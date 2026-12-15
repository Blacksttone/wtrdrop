package com.waterdrop.app;

import android.app.AlarmManager;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.os.SystemClock;
import androidx.core.app.NotificationCompat;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

/**
 * Delivery confirmation buttons (notification and pop-up):
 * Confirm = confirm in the background (no app opening); Later = hide now and remind
 * (notification + pop-up again) after 2 hours; REMIND = the 2-hour alarm.
 */
public class ConfirmDeliveryReceiver extends BroadcastReceiver {
    static final String ACTION_CONFIRM = "com.waterdrop.app.CONFIRM_DELIVERY";
    static final String ACTION_LATER = "com.waterdrop.app.CONFIRM_LATER";
    static final String ACTION_REMIND = "com.waterdrop.app.CONFIRM_REMIND";
    static final long REMIND_AFTER_MS = 2L * 60 * 60 * 1000;

    /** Everything needed to show / confirm one delivery again later. */
    static Bundle extras(String title, String body, String link, String token, String qty, String url, String key) {
        Bundle b = new Bundle();
        b.putString("title", title); b.putString("body", body); b.putString("link", link);
        b.putString("token", token); b.putString("qty", qty); b.putString("url", url); b.putString("key", key);
        return b;
    }

    static PendingIntent action(Context ctx, String action, Bundle extras, int code) {
        Intent i = new Intent(ctx, ConfirmDeliveryReceiver.class).setAction(action).putExtras(extras);
        return PendingIntent.getBroadcast(ctx, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    @Override
    public void onReceive(Context ctx, Intent intent) {
        Context app = ctx.getApplicationContext();
        Bundle x = intent.getExtras() == null ? new Bundle() : intent.getExtras();
        String act = intent.getAction();
        if (ACTION_LATER.equals(act)) {
            later(app, x);
        } else if (ACTION_CONFIRM.equals(act)) {
            PendingResult pending = goAsync();
            confirm(app, x, pending::finish);
        } else if (ACTION_REMIND.equals(act)) {
            PendingResult pending = goAsync();
            remind(app, x, pending::finish);
        }
    }

    /** Hide the alert and pop-up now; bring both back in 2 hours. */
    static void later(Context app, Bundle x) {
        ((NotificationManager) app.getSystemService(Context.NOTIFICATION_SERVICE)).cancel(PopupMessagingService.NOTIFICATION_ID);
        DeliveryPopup.dismiss();
        if (x.getString("token") == null) return;
        AlarmManager am = (AlarmManager) app.getSystemService(Context.ALARM_SERVICE);
        PendingIntent pi = action(app, ACTION_REMIND, x, PopupMessagingService.NOTIFICATION_ID + 20);
        am.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, SystemClock.elapsedRealtime() + REMIND_AFTER_MS, pi);
    }

    /** 2 hours later: still waiting? Then notification + pop-up again. */
    static void remind(Context app, Bundle x, Runnable done) {
        new Thread(() -> {
            try {
                String url = x.getString("url");
                JSONObject r = url == null ? null : post(url.replace("confirm_delivery_by_token", "delivery_token_waiting"), x.getString("key"), x.getString("token"));
                boolean waiting = r == null || r.optBoolean("waiting", true); // no internet: remind anyway
                if (waiting) {
                    new android.os.Handler(android.os.Looper.getMainLooper()).post(() ->
                        PopupMessagingService.showPopup(app, "Reminder: " + nn(x.getString("title"), "Please confirm your water delivery"),
                            x.getString("body"), x.getString("link"), x.getString("token"), x.getString("qty"), x.getString("url"), x.getString("key")));
                }
            } catch (Exception ignored) {
            } finally {
                done.run();
            }
        }).start();
    }

    /** Confirm with the one-time token, then show a short result. */
    static void confirm(Context app, Bundle x, Runnable done) {
        DeliveryPopup.dismiss();
        ((NotificationManager) app.getSystemService(Context.NOTIFICATION_SERVICE)).cancel(PopupMessagingService.NOTIFICATION_ID);
        String link = x.getString("link");
        new Thread(() -> {
            try {
                JSONObject res = post(x.getString("url"), x.getString("key"), x.getString("token"));
                if (res != null && res.optBoolean("ok")) {
                    int q = res.optInt("quantity", 0);
                    result(app, "Delivery confirmed ✓", q + (q == 1 ? " can" : " cans") + " added to your stock.", null);
                } else {
                    String why = res == null ? "" : res.optString("reason");
                    result(app, "Could not confirm",
                        "expired".equals(why) || "not_waiting".equals(why)
                            ? "This delivery was already handled. Tap to open the app."
                            : "Tap to open the app and confirm there.", link);
                }
            } catch (Exception e) {
                result(app, "Could not confirm", "No internet? Tap to open the app and confirm there.", link);
            } finally {
                if (done != null) done.run();
            }
        }).start();
    }

    private static String nn(String s, String d) { return s == null || s.isEmpty() ? d : s; }

    static JSONObject post(String url, String key, String token) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(10000);
        c.setReadTimeout(10000);
        c.setRequestMethod("POST");
        c.setDoOutput(true);
        c.setRequestProperty("Content-Type", "application/json");
        c.setRequestProperty("apikey", key);
        // Legacy anon keys are JWTs and also go in Authorization; new publishable keys must not.
        if (key != null && key.startsWith("eyJ")) c.setRequestProperty("Authorization", "Bearer " + key);
        byte[] body = new JSONObject().put("p_token", token).toString().getBytes(StandardCharsets.UTF_8);
        try (OutputStream os = c.getOutputStream()) { os.write(body); }
        int code = c.getResponseCode();
        InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
        if (in == null || code >= 400) return null;
        ByteArrayOutputStream buf = new ByteArrayOutputStream();
        byte[] b = new byte[2048];
        int n;
        while ((n = in.read(b)) > 0) buf.write(b, 0, n);
        in.close();
        return new JSONObject(buf.toString("UTF-8"));
    }

    static void result(Context ctx, String title, String text, String link) {
        PopupMessagingService.ensureChannel(ctx);
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, PopupMessagingService.CHANNEL)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title)
            .setContentText(text)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setSilent(true)
            .setAutoCancel(true);
        if (link != null) {
            Intent open = new Intent(Intent.ACTION_VIEW, PopupMessagingService.popupUri(link), ctx, MainActivity.class);
            open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            b.setContentIntent(PendingIntent.getActivity(ctx, PopupMessagingService.NOTIFICATION_ID + 3, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        } else {
            b.setTimeoutAfter(8000);
        }
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        nm.notify(PopupMessagingService.NOTIFICATION_ID + 10, b.build());
    }
}
