package com.waterdrop.app;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import com.capacitorjs.plugins.pushnotifications.MessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.Map;

/**
 * Receives push messages. A message with data.popup = "1" (delivery confirmation) is shown
 * as a small pop-up notification with Confirm / Later buttons. Everything else goes to Capacitor as before.
 */
public class PopupMessagingService extends MessagingService {
    static final String CHANNEL = "popup";
    static final int NOTIFICATION_ID = 4711;

    @Override
    public void onMessageReceived(@NonNull RemoteMessage msg) {
        super.onMessageReceived(msg);
        Map<String, String> data = msg.getData();
        if (!"1".equals(data.get("popup"))) return;
        showPopup(this, data.get("title"), data.get("body"), data.get("link"),
            data.get("confirm_token"), data.get("confirm_qty"), data.get("confirm_url"), data.get("confirm_key"));
    }

    static Uri popupUri(String link) {
        String l = link == null || !link.startsWith("/") ? "/app/deliveries" : link;
        String sep = l.contains("?") ? "&" : "?";
        return Uri.parse("com.waterdrop.app://popup?link=" + Uri.encode(l + sep + "confirm=1"));
    }

    static void ensureChannel(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm.getNotificationChannel(CHANNEL) != null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Delivery confirmation pop-up", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("Full-screen pop-up to confirm a water delivery");
        ch.enableVibration(true);
        ch.setVibrationPattern(new long[] {0, 600, 300, 600, 300, 600});
        ch.setLockscreenVisibility(android.app.Notification.VISIBILITY_PUBLIC);
        ch.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION),
            new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT).build());
        nm.createNotificationChannel(ch);
    }

    static void showPopup(Context ctx, String title, String body, String link) {
        showPopup(ctx, title, body, link, null, null, null, null);
    }

    /**
     * A small heads-up notification (it does not open the app by itself):
     * "Confirm N cans" confirms in the background, "Later" just closes it,
     * tapping the text opens the app to change the count.
     */
    static void showPopup(Context ctx, String title, String body, String link, String token, String qty, String url, String key) {
        ensureChannel(ctx);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        Intent open = new Intent(Intent.ACTION_VIEW, popupUri(link), ctx, MainActivity.class);
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent openPi = PendingIntent.getActivity(ctx, NOTIFICATION_ID, open, flags);

        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title == null ? "Please confirm your water delivery" : title)
            .setContentText(body == null ? "" : body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body == null ? "" : body))
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setAutoCancel(true)
            .setContentIntent(openPi);

        if (token != null && url != null && key != null) {
            PendingIntent confirmPi = ConfirmDeliveryReceiver.action(ctx, ConfirmDeliveryReceiver.ACTION_CONFIRM,
                ConfirmDeliveryReceiver.extras(title, body, link, token, qty, url, key), NOTIFICATION_ID + 1);
            String n = qty == null ? "" : qty + " ";
            String label = "1".equals(qty) ? "Confirm 1 can" : "Confirm " + n + "cans";
            b.addAction(0, label, confirmPi);
        } else {
            b.addAction(0, "Confirm", openPi); // older server: open the app's confirm box
        }
        android.os.Bundle extras = ConfirmDeliveryReceiver.extras(title, body, link, token, qty, url, key);
        PendingIntent laterPi = ConfirmDeliveryReceiver.action(ctx, ConfirmDeliveryReceiver.ACTION_LATER, extras, NOTIFICATION_ID + 2);
        b.addAction(0, "Later (2 hrs)", laterPi);

        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        nm.notify(NOTIFICATION_ID, b.build());

        // Also float a small pop-up over whatever app is open (does not open Waterdrop).
        if (DeliveryPopup.canShow(ctx)) {
            android.os.Bundle px = ConfirmDeliveryReceiver.extras(title, body, link, token, qty, url, key);
            Context app = ctx.getApplicationContext();
            new android.os.Handler(android.os.Looper.getMainLooper()).post(() -> DeliveryPopup.show(app, px));
        }
    }
}
