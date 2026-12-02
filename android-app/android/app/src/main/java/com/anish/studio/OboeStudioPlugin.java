package com.anish.studio;

import android.Manifest;
import android.content.pm.PackageManager;
import android.util.Base64;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;

@CapacitorPlugin(name = "OboeStudio")
public class OboeStudioPlugin extends Plugin {
    static {
        System.loadLibrary("oboe_studio");
    }

    private String activeWavPath = null;

    private native boolean nativeStartCapture(String wavPath);
    private native void nativeStopCapture();
    private native void nativeSetDspParams(float gain, float gateThresholdDb, boolean rnnoiseEnabled);
    private native float nativeGetInputLevel();

    @PluginMethod
    public void startCapture(PluginCall call) {
        if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.RECORD_AUDIO)
                != PackageManager.PERMISSION_GRANTED) {
            call.reject("RECORD_AUDIO permission not granted.");
            return;
        }
        File outFile = new File(getContext().getCacheDir(), "oboe_capture_" + System.currentTimeMillis() + ".wav");
        activeWavPath = outFile.getAbsolutePath();
        boolean ok = nativeStartCapture(activeWavPath);
        if (!ok) {
            call.reject("Failed to start Oboe audio stream.");
            return;
        }
        JSObject ret = new JSObject();
        ret.put("started", true);
        ret.put("path", activeWavPath);
        call.resolve(ret);
    }

    @PluginMethod
    public void stopCapture(PluginCall call) {
        nativeStopCapture();
        JSObject ret = new JSObject();
        if (activeWavPath == null) {
            ret.put("ok", false);
            call.resolve(ret);
            return;
        }
        File wavFile = new File(activeWavPath);
        if (!wavFile.exists() || wavFile.length() <= 44) {
            ret.put("ok", false);
            call.resolve(ret);
            return;
        }
        try (FileInputStream fis = new FileInputStream(wavFile);
             ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = fis.read(buf)) != -1) {
                bos.write(buf, 0, n);
            }
            String b64 = Base64.encodeToString(bos.toByteArray(), Base64.NO_WRAP);
            ret.put("ok", true);
            ret.put("path", activeWavPath);
            ret.put("base64", b64);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to read captured WAV: " + e.getMessage());
        } finally {
            try {
                wavFile.delete();
            } catch (Exception ignored) {
            }
            activeWavPath = null;
        }
    }

    @PluginMethod
    public void setDspParams(PluginCall call) {
        float gain = call.getFloat("gain", 1.5f);
        float gateThreshold = call.getFloat("gateThreshold", -46.0f);
        boolean rnnoiseEnabled = call.getBoolean("rnnoiseEnabled", true);
        nativeSetDspParams(gain, gateThreshold, rnnoiseEnabled);
        call.resolve();
    }

    @PluginMethod
    public void getInputLevel(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("db", nativeGetInputLevel());
        call.resolve(ret);
    }
}
