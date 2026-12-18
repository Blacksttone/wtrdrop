package com.waterdrop.app;

import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.os.Handler;
import android.os.Looper;
import android.widget.Toast;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Checks and opens the settings the delivery pop-up needs. */
@CapacitorPlugin(name = "WdPopup")
public class PopupPlugin extends Plugin {
    @PluginMethod
    public void status(PluginCall call) {
        Context ctx = getContext();
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        JSObject r = new JSObject();
        r.put("notifications", nm.areNotificationsEnabled());
        r.put("fullScreen", Build.VERSION.SDK_INT < 34 || nm.canUseFullScreenIntent());
        r.put("overlay", Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(ctx));
        call.resolve(r);
    }

    /** The app's look (boy / girl) and language, so the native pop-up matches. */
    @PluginMethod
    public void setPrefs(PluginCall call) {
        android.content.SharedPreferences.Editor e = getContext().getSharedPreferences(DeliveryPopup.PREFS, Context.MODE_PRIVATE).edit();
        String look = call.getString("look"), lang = call.getString("lang");
        if (look != null) e.putString("look", look);
        if (lang != null) e.putString("lang", lang);
        e.apply();
        call.resolve(new JSObject());
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        String which = call.getString("which", "overlay");
        Context ctx = getContext();
        Uri pkg = Uri.parse("package:" + ctx.getPackageName());
        Intent i;
        if ("fullScreen".equals(which) && Build.VERSION.SDK_INT >= 34) {
            i = new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, pkg);
        } else if ("overlay".equals(which) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            i = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, pkg);
        } else {
            i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, ctx.getPackageName());
        }
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            ctx.startActivity(i);
        } catch (Exception e) {
            ctx.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        }
        // Some phones (Xiaomi, Oppo...) ignore the package and show every app: leave a hint over Settings.
        final String hint = call.getString("hint");
        if (hint != null && !hint.isEmpty()) {
            final Context app = ctx.getApplicationContext();
            final Handler h = new Handler(Looper.getMainLooper());
            h.postDelayed(() -> Toast.makeText(app, hint, Toast.LENGTH_LONG).show(), 700);
            h.postDelayed(() -> Toast.makeText(app, hint, Toast.LENGTH_LONG).show(), 4400);
        }
        call.resolve(new JSObject());
    }
}