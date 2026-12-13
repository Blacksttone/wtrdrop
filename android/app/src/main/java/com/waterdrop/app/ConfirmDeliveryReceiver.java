package com.waterdrop.app;

import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import androidx.core.app.NotificationCompat;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

/** The delivery pop-up's buttons: Confirm (in the background, no app opening) and Later. */
public class ConfirmDeliveryReceiver extends BroadcastReceiver {
    static final String ACTION_CONFIRM = "com.waterdrop.app.CONFIRM_DELIVERY";
    static final String ACTION_LATER = "com.waterdrop.app.CONFIRM_LATER";

    @Override
    public void onReceive(Context ctx, Intent intent) {
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (ACTION_LATER.equals(intent.getAction())) {
            nm.cancel(PopupMessagingService.NOTIFICATION_ID);
            return;
        }
        if (!ACTION_CONFIRM.equals(intent.getAction())) return;
        final PendingResult pending = goAsync();
        final Context app = ctx.getApplicationContext();
        final String token = intent.getStringExtra("token");
        final String url = intent.getStringExtra("url");
        final String key = intent.getStringExtra("key");
        final String link = intent.getStringExtra("link");
        nm.cancel(PopupMessagingService.NOTIFICATION_ID);
        new Thread(() -> {
            try {
                JSONObject res = post(url, key, token);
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
                pending.finish();
            }
        }).start();
    }

    private static JSONObject post(String url, String key, String token) throws Exception {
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

    private static void result(Context ctx, String title, String text, String link) {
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
