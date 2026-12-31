package com.waterdrop.app;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Opens a UPI app (GPay, PhonePe, Paytm…) for a upi://pay link and hands back what the app reports
 * when the person returns: the raw "response" text (Status=SUCCESS&txnRef=…&ApprovalRefNo=…).
 * Some apps send nothing back; then response is empty and the screen asks for the reference instead.
 */
@CapacitorPlugin(name = "WdUpiPay")
public class UpiPayPlugin extends Plugin {

    @PluginMethod
    public void pay(PluginCall call) {
        String url = call.getString("url");
        if (url == null || !url.startsWith("upi://")) { call.reject("Not a UPI link", "bad_url"); return; }
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
        Intent chooser = Intent.createChooser(intent, call.getString("title", "Pay with"));
        try {
            startActivityForResult(call, chooser, "onPaid");
        } catch (ActivityNotFoundException e) {
            call.reject("No UPI app found on this phone", "no_upi_app");
        }
    }

    @ActivityCallback
    private void onPaid(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject out = new JSObject();
        out.put("resultCode", result.getResultCode());
        String response = "";
        Intent data = result.getData();
        if (data != null) {
            String r = data.getStringExtra("response");
            if (r == null) {
                // A few apps put the fields straight into the extras.
                Bundle extras = data.getExtras();
                if (extras != null) {
                    StringBuilder sb = new StringBuilder();
                    for (String k : extras.keySet()) {
                        Object v = extras.get(k);
                        if (v != null) { if (sb.length() > 0) sb.append('&'); sb.append(k).append('=').append(v); }
                    }
                    r = sb.toString();
                }
            }
            if (r != null) response = r;
        }
        out.put("response", response);
        call.resolve(out);
    }
}
