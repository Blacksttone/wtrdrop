package com.waterdrop.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.widget.RemoteViews;

/** Home-screen widget: "💧 5 cans left · Runs out Wed". Tapping it opens the app. */
public class WaterWidgetProvider extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) manager.updateAppWidget(id, build(context));
    }

    static void refreshAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, WaterWidgetProvider.class));
        for (int id : ids) manager.updateAppWidget(id, build(context));
    }

    static RemoteViews build(Context context) {
        SharedPreferences p = context.getSharedPreferences(WaterWidgetPlugin.PREFS, Context.MODE_PRIVATE);
        String cans = p.getString("cans", null);
        String line = p.getString("line", "");
        String level = p.getString("level", "unknown");
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.widget_water);
        if (cans == null) {
            v.setTextViewText(R.id.widget_cans, "💧");
            v.setTextViewText(R.id.widget_label, "Waterdrop");
            v.setTextViewText(R.id.widget_line, "Open the app once to show your cans here");
        } else {
            v.setTextViewText(R.id.widget_cans, cans);
            v.setTextViewText(R.id.widget_label, "1".equals(cans) ? "can left" : "cans left");
            v.setTextViewText(R.id.widget_line, line);
        }
        int color;
        switch (level) {
            case "critical": color = Color.parseColor("#DC2626"); break;
            case "low": color = Color.parseColor("#D97706"); break;
            case "ok": color = Color.parseColor("#0B6BCB"); break;
            default: color = Color.parseColor("#64748B");
        }
        v.setTextColor(R.id.widget_cans, color);
        Intent open = new Intent(context, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        v.setOnClickPendingIntent(R.id.widget_root, pi);
        return v;
    }
}
