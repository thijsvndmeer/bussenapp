package com.bussen.app;

import android.content.Intent;
import android.net.Uri;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "DeepLink")
public class DeepLinkPlugin extends Plugin {
    private static String pendingUrl = null;
    private static DeepLinkPlugin activeInstance = null;

    @Override
    public void load() {
        super.load();
        synchronized (DeepLinkPlugin.class) {
            activeInstance = this;
        }
    }

    @Override
    protected void handleOnDestroy() {
        synchronized (DeepLinkPlugin.class) {
            if (activeInstance == this) {
                activeInstance = null;
            }
        }
        super.handleOnDestroy();
    }

    public static synchronized void handleIncomingIntent(Intent intent) {
        if (intent == null || !Intent.ACTION_VIEW.equals(intent.getAction())) {
            return;
        }
        Uri data = intent.getData();
        if (data == null) {
            return;
        }
        String url = data.toString();
        // Clear data so configuration changes / resume do not replay the same invite
        intent.setData(null);

        if (activeInstance != null && activeInstance.hasListeners("appUrlOpen")) {
            activeInstance.emitUrl(url);
        } else {
            pendingUrl = url;
        }
    }

    private void emitUrl(String url) {
        JSObject payload = new JSObject();
        payload.put("url", url);
        notifyListeners("appUrlOpen", payload);
    }

    @PluginMethod
    public void consumePendingUrl(PluginCall call) {
        String url;
        synchronized (DeepLinkPlugin.class) {
            url = pendingUrl;
            pendingUrl = null;
        }
        JSObject ret = new JSObject();
        ret.put("url", url != null ? url : JSObject.NULL);
        call.resolve(ret);
    }
}
