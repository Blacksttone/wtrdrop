package com.waterdrop.app;

import android.content.Context;
import android.content.SharedPreferences;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Lets the web app hand the latest stock numbers to the home-screen widget. */
@CapacitorPlugin(name = "WaterWidget")
public class WaterWidgetPlugin extends Plugin {
    static final String PREFS = "waterdrop_widget";

    @PluginMethod
    public void update(PluginCall call) {
        Context ctx = getContext();
        SharedPreferences.Editor e = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit();
        e.putString("cans", call.getString("cans", "?"));
        e.putString("line", call.getString("line", ""));
        e.putString("level", call.getString("level", "unknown"));
        e.putLong("updated", System.currentTimeMillis());
        e.apply();
        WaterWidgetProvider.refreshAll(ctx);
        call.resolve(new JSObject());
    }

    @PluginMethod
    public void clear(PluginCall call) {
        getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().clear().apply();
        WaterWidgetProvider.refreshAll(getContext());
        call.resolve(new JSObject());
    }
}
