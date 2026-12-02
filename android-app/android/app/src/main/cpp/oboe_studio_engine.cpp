#include <jni.h>
#include <oboe/Oboe.h>
#include <android/log.h>
#include <atomic>
#include <cmath>
#include <cstdio>
#include <cstdint>
#include <cstring>
#include <memory>
#include <mutex>
#include <string>

extern "C" {
#include "rnnoise.h"
}

#define LOG_TAG "OboeStudioEngine"
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, LOG_TAG, __VA_ARGS__)

namespace {

constexpr int kSampleRate = 48000;
constexpr int kRnFrameSize = 480; // 10ms @ 48kHz

struct Biquad {
    float b0 = 1.0f, b1 = 0.0f, b2 = 0.0f, a1 = 0.0f, a2 = 0.0f;
    float z1 = 0.0f, z2 = 0.0f;

    void reset() {
        z1 = 0.0f;
        z2 = 0.0f;
    }

    void setHighPass(float freqHz, float q, float sr) {
        float w0 = 2.0f * static_cast<float>(M_PI) * freqHz / sr;
        float cosW = std::cos(w0);
        float alpha = std::sin(w0) / (2.0f * q);
        float a0 = 1.0f + alpha;
        b0 = ((1.0f + cosW) * 0.5f) / a0;
        b1 = (-(1.0f + cosW)) / a0;
        b2 = ((1.0f + cosW) * 0.5f) / a0;
        a1 = (-2.0f * cosW) / a0;
        a2 = (1.0f - alpha) / a0;
    }

    void setPeaking(float freqHz, float gainDb, float q, float sr) {
        float A = std::pow(10.0f, gainDb / 40.0f);
        float w0 = 2.0f * static_cast<float>(M_PI) * freqHz / sr;
        float cosW = std::cos(w0);
        float alpha = std::sin(w0) / (2.0f * q);
        float a0 = 1.0f + alpha / A;
        b0 = (1.0f + alpha * A) / a0;
        b1 = (-2.0f * cosW) / a0;
        b2 = (1.0f - alpha * A) / a0;
        a1 = (-2.0f * cosW) / a0;
        a2 = (1.0f - alpha / A) / a0;
    }

    inline float process(float x) {
        float y = b0 * x + z1;
        z1 = b1 * x - a1 * y + z2;
        z2 = b2 * x - a2 * y;
        return y;
    }
};

class OboeStudioEngine : public oboe::AudioStreamDataCallback {
public:
    OboeStudioEngine() {
        hpf_.setHighPass(85.0f, 0.7f, static_cast<float>(kSampleRate));
        presenceEq_.setPeaking(4500.0f, 3.0f, 1.2f, static_cast<float>(kSampleRate));
    }

    ~OboeStudioEngine() override {
        stopCapture();
    }

    bool startCapture(const std::string& wavPath) {
        stopCapture();

        std::lock_guard<std::mutex> lock(mutex_);
        wavFile_ = std::fopen(wavPath.c_str(), "wb");
        if (!wavFile_) {
            LOGE("Failed to open WAV file: %s", wavPath.c_str());
            return false;
        }
        uint8_t header[44] = {0};
        std::fwrite(header, 1, 44, wavFile_);
        pcmBytesWritten_ = 0;

        rnState_ = rnnoise_create(nullptr);
        rnFill_ = 0;
        hpf_.reset();
        presenceEq_.reset();
        gateEnv_ = 1.0f;
        latestRmsDb_.store(-60.0f);

        oboe::AudioStreamBuilder builder;
        builder.setDirection(oboe::Direction::Input)
            ->setPerformanceMode(oboe::PerformanceMode::LowLatency)
            ->setSharingMode(oboe::SharingMode::Shared)
            ->setSampleRate(kSampleRate)
            ->setChannelCount(oboe::ChannelCount::Mono)
            ->setFormat(oboe::AudioFormat::Float)
            ->setInputPreset(oboe::InputPreset::Unprocessed)
            ->setDataCallback(this);

        oboe::Result result = builder.openStream(stream_);
        if (result != oboe::Result::OK || !stream_) {
            LOGE("Oboe openStream failed: %s", oboe::convertToText(result));
            cleanupLocked();
            return false;
        }

        result = stream_->requestStart();
        if (result != oboe::Result::OK) {
            LOGE("Oboe requestStart failed: %s", oboe::convertToText(result));
            cleanupLocked();
            return false;
        }
        capturing_.store(true);
        return true;
    }

    void stopCapture() {
        capturing_.store(false);
        std::lock_guard<std::mutex> lock(mutex_);
        cleanupLocked();
    }

    void setDspParams(float gain, float gateThresholdDb, bool rnnoiseEnabled) {
        preampGain_.store(std::fmax(1.0f, std::fmin(4.0f, gain)));
        gateThresholdDb_.store(gateThresholdDb);
        rnnoiseEnabled_.store(rnnoiseEnabled);
    }

    float getInputLevelDb() const {
        return latestRmsDb_.load();
    }

    oboe::DataCallbackResult onAudioReady(
        oboe::AudioStream* /*audioStream*/,
        void* audioData,
        int32_t numFrames) override {
        if (!capturing_.load()) {
            return oboe::DataCallbackResult::Stop;
        }
        const auto* input = static_cast<const float*>(audioData);
        for (int32_t i = 0; i < numFrames; ++i) {
            rnFrame_[rnFill_++] = input[i];
            if (rnFill_ == kRnFrameSize) {
                processFrame();
                rnFill_ = 0;
            }
        }
        return oboe::DataCallbackResult::Continue;
    }

private:
    void processFrame() {
        // 1. Optional RNNoise neural noise suppression (expects [-32768, 32767])
        if (rnnoiseEnabled_.load() && rnState_) {
            for (int i = 0; i < kRnFrameSize; ++i) {
                rnFrame_[i] *= 32768.0f;
            }
            rnnoise_process_frame(rnState_, rnFrame_, rnFrame_);
            for (int i = 0; i < kRnFrameSize; ++i) {
                rnFrame_[i] *= (1.0f / 32768.0f);
            }
        }

        // 2. 85 Hz HPF + compute RMS for adaptive Noise Gate
        double sumSq = 0.0;
        for (int i = 0; i < kRnFrameSize; ++i) {
            float s = hpf_.process(rnFrame_[i]);
            rnFrame_[i] = s;
            sumSq += static_cast<double>(s) * static_cast<double>(s);
        }
        float rms = std::sqrt(static_cast<float>(sumSq / kRnFrameSize));
        float rmsDb = (rms > 1e-6f) ? (20.0f * std::log10(rms)) : -120.0f;

        // 3. Adaptive Noise Gate (8ms attack / 180ms release)
        float gateThresh = gateThresholdDb_.load();
        float targetGate = (gateThresh <= -90.0f || rmsDb >= gateThresh) ? 1.0f : 0.01f;
        float coeff = (targetGate > gateEnv_) ? 0.72f : 0.055f; // per-10ms frame smoothing
        gateEnv_ += (targetGate - gateEnv_) * coeff;

        float gain = preampGain_.load();
        double outSumSq = 0.0;
        int16_t pcmOut[kRnFrameSize];

        for (int i = 0; i < kRnFrameSize; ++i) {
            float s = rnFrame_[i] * gateEnv_ * gain;
            // 4. +3 dB @ 4.5 kHz Presence EQ
            s = presenceEq_.process(s);
            // 5. Soft Limiter
            if (std::fabs(s) > 0.85f) {
                s = 0.85f * std::tanh(s / 0.85f);
            }
            if (s > 0.99f) s = 0.99f;
            else if (s < -0.99f) s = -0.99f;
            outSumSq += static_cast<double>(s) * static_cast<double>(s);
            pcmOut[i] = static_cast<int16_t>(std::lrintf(s * 32767.0f));
        }

        float outRms = std::sqrt(static_cast<float>(outSumSq / kRnFrameSize));
        float outDb = (outRms > 1e-6f) ? (20.0f * std::log10(outRms)) : -60.0f;
        latestRmsDb_.store(std::fmax(-60.0f, std::fmin(0.0f, outDb)));

        if (wavFile_) {
            std::fwrite(pcmOut, sizeof(int16_t), kRnFrameSize, wavFile_);
            pcmBytesWritten_ += static_cast<uint32_t>(kRnFrameSize * sizeof(int16_t));
        }
    }

    void cleanupLocked() {
        if (stream_) {
            stream_->stop();
            stream_->close();
            stream_.reset();
        }
        if (rnState_) {
            rnnoise_destroy(rnState_);
            rnState_ = nullptr;
        }
        if (wavFile_) {
            // Write valid 44-byte RIFF/WAVE header (48kHz, 16-bit mono PCM)
            uint32_t dataSize = pcmBytesWritten_;
            uint32_t riffSize = 36 + dataSize;
            uint16_t audioFormat = 1;
            uint16_t numChannels = 1;
            uint32_t sampleRate = kSampleRate;
            uint32_t byteRate = kSampleRate * numChannels * 2;
            uint16_t blockAlign = numChannels * 2;
            uint16_t bitsPerSample = 16;

            std::fseek(wavFile_, 0, SEEK_SET);
            std::fwrite("RIFF", 1, 4, wavFile_);
            std::fwrite(&riffSize, 4, 1, wavFile_);
            std::fwrite("WAVE", 1, 4, wavFile_);
            std::fwrite("fmt ", 1, 4, wavFile_);
            uint32_t fmtSize = 16;
            std::fwrite(&fmtSize, 4, 1, wavFile_);
            std::fwrite(&audioFormat, 2, 1, wavFile_);
            std::fwrite(&numChannels, 2, 1, wavFile_);
            std::fwrite(&sampleRate, 4, 1, wavFile_);
            std::fwrite(&byteRate, 4, 1, wavFile_);
            std::fwrite(&blockAlign, 2, 1, wavFile_);
            std::fwrite(&bitsPerSample, 2, 1, wavFile_);
            std::fwrite("data", 1, 4, wavFile_);
            std::fwrite(&dataSize, 4, 1, wavFile_);
            std::fclose(wavFile_);
            wavFile_ = nullptr;
        }
    }

    std::mutex mutex_;
    std::shared_ptr<oboe::AudioStream> stream_;
    DenoiseState* rnState_ = nullptr;
    FILE* wavFile_ = nullptr;
    uint32_t pcmBytesWritten_ = 0;

    float rnFrame_[kRnFrameSize] = {0};
    int rnFill_ = 0;
    Biquad hpf_;
    Biquad presenceEq_;
    float gateEnv_ = 1.0f;

    std::atomic<bool> capturing_{false};
    std::atomic<float> preampGain_{1.5f};
    std::atomic<float> gateThresholdDb_{-46.0f};
    std::atomic<bool> rnnoiseEnabled_{true};
    std::atomic<float> latestRmsDb_{-60.0f};
};

OboeStudioEngine gEngine;

} // namespace

extern "C" {

JNIEXPORT jboolean JNICALL
Java_com_anish_studio_OboeStudioPlugin_nativeStartCapture(JNIEnv* env, jobject /*thiz*/, jstring wavPath) {
    const char* pathChars = env->GetStringUTFChars(wavPath, nullptr);
    std::string path(pathChars ? pathChars : "");
    if (pathChars) env->ReleaseStringUTFChars(wavPath, pathChars);
    return gEngine.startCapture(path) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT void JNICALL
Java_com_anish_studio_OboeStudioPlugin_nativeStopCapture(JNIEnv* /*env*/, jobject /*thiz*/) {
    gEngine.stopCapture();
}

JNIEXPORT void JNICALL
Java_com_anish_studio_OboeStudioPlugin_nativeSetDspParams(
    JNIEnv* /*env*/,
    jobject /*thiz*/,
    jfloat gain,
    jfloat gateThresholdDb,
    jboolean rnnoiseEnabled) {
    gEngine.setDspParams(gain, gateThresholdDb, rnnoiseEnabled == JNI_TRUE);
}

JNIEXPORT jfloat JNICALL
Java_com_anish_studio_OboeStudioPlugin_nativeGetInputLevel(JNIEnv* /*env*/, jobject /*thiz*/) {
    return gEngine.getInputLevelDb();
}

} // extern "C"
