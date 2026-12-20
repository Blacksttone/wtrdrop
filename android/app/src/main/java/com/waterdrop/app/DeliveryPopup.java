package com.waterdrop.app;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * Small card that floats over whatever app is open (needs "Display over other apps"),
 * without opening Waterdrop: title, message, Later and Confirm N cans.
 * Colours follow the app look (blue boy / pink girl); buttons follow the app language.
 */
final class DeliveryPopup {
    static final String PREFS = "waterdrop_prefs";
    private static View current;

    private DeliveryPopup() {}

    static boolean canShow(Context ctx) {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(ctx);
    }

    static void dismiss() {
        View v = current;
        current = null;
        if (v == null) return;
        try { ((WindowManager) v.getContext().getSystemService(Context.WINDOW_SERVICE)).removeView(v); } catch (Exception ignored) { }
    }

    private static int dp(Context c, float v) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, c.getResources().getDisplayMetrics()));
    }

    private static GradientDrawable round(int color, float radius, int stroke, int strokeColor) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(color);
        g.setCornerRadius(radius);
        if (stroke > 0) g.setStroke(stroke, strokeColor);
        return g;
    }

    /** Must run on the main thread. */
    static void show(Context app, Bundle x) {
        if (!canShow(app)) return;
        dismiss();
        SharedPreferences p = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        boolean girl = "girl".equals(p.getString("look", "boy"));
        String lang = p.getString("lang", "en");
        boolean ta = "ta".equals(lang);
        int primary = girl ? Color.parseColor("#DB2777") : Color.parseColor("#0B6BCB");
        int soft = girl ? Color.parseColor("#FCE7F3") : Color.parseColor("#E0F2FE");
        String qty = x.getString("qty");

        LinearLayout card = new LinearLayout(app);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(dp(app, 18), dp(app, 18), dp(app, 18), dp(app, 16));
        card.setBackground(round(Color.WHITE, dp(app, 24), dp(app, 2), soft));
        card.setElevation(dp(app, 12));

        LinearLayout head = new LinearLayout(app);
        head.setGravity(Gravity.CENTER_VERTICAL);
        ImageView icon = new ImageView(app);
        icon.setImageResource(R.mipmap.ic_launcher);
        icon.setBackground(round(soft, dp(app, 14), 0, 0));
        icon.setPadding(dp(app, 6), dp(app, 6), dp(app, 6), dp(app, 6));
        head.addView(icon, new LinearLayout.LayoutParams(dp(app, 46), dp(app, 46)));
        TextView title = new TextView(app);
        title.setText(x.getString("title") == null ? (ta ? "டெலிவரியை உறுதிப்படுத்தவும்" : "hi".equals(lang) ? "कृपया अपनी पानी डिलीवरी की पुष्टि करें" : "te".equals(lang) ? "దయచేసి మీ నీటి డెలివరీని నిర్ధారించండి" : "ml".equals(lang) ? "നിങ്ങളുടെ വെള്ളം ഡെലിവറി ഉറപ്പാക്കുക" : "Please confirm your water delivery") : x.getString("title"));
        title.setTextColor(Color.parseColor("#0F172A"));
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        LinearLayout.LayoutParams tl = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        tl.leftMargin = dp(app, 12);
        head.addView(title, tl);
        card.addView(head);

        TextView body = new TextView(app);
        body.setText(x.getString("body") == null ? "" : x.getString("body"));
        body.setTextColor(Color.parseColor("#475569"));
        body.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14.5f);
        body.setLineSpacing(0, 1.15f);
        LinearLayout.LayoutParams bl = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        bl.topMargin = dp(app, 10);
        card.addView(body, bl);
        // Tap the message to open the app (to change the count).
        body.setOnClickListener(v -> {
            dismiss();
            Intent open = new Intent(Intent.ACTION_VIEW, PopupMessagingService.popupUri(x.getString("link")), app, MainActivity.class);
            open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            try { app.startActivity(open); } catch (Exception ignored) { }
        });

        LinearLayout row = new LinearLayout(app);
        LinearLayout.LayoutParams rl = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        rl.topMargin = dp(app, 16);
        Button later = new Button(app);
        later.setAllCaps(false);
        later.setText(ta ? "பிறகு (2 மணி)" : "hi".equals(lang) ? "बाद में (2 घंटे)" : "te".equals(lang) ? "తర్వాత (2 గం.)" : "ml".equals(lang) ? "പിന്നീട് (2 മണി.)" : "Later (2 hrs)");
        later.setTextColor(primary);
        later.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        later.setBackground(round(soft, dp(app, 16), 0, 0));
        later.setStateListAnimator(null);
        Button ok = new Button(app);
        ok.setAllCaps(false);
        String n = qty == null ? "" : qty;
        ok.setText(ta ? ("உறுதி " + n + " கேன்").trim() : "hi".equals(lang) ? (n + " कैन पुष्टि करें").trim() : "te".equals(lang) ? (n + " క్యాన్ నిర్ధారించు").trim() : "ml".equals(lang) ? (n + " കാൻ ഉറപ്പാക്കുക").trim() : ("1".equals(n) ? "Confirm 1 can" : ("Confirm " + n + " cans").replace("  ", " ")));
        ok.setTextColor(Color.WHITE);
        ok.setTypeface(Typeface.DEFAULT_BOLD);
        ok.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        ok.setBackground(round(primary, dp(app, 16), 0, 0));
        ok.setStateListAnimator(null);
        LinearLayout.LayoutParams lp1 = new LinearLayout.LayoutParams(0, dp(app, 50), 1f);
        LinearLayout.LayoutParams lp2 = new LinearLayout.LayoutParams(0, dp(app, 50), 1.3f);
        lp2.leftMargin = dp(app, 10);
        row.addView(later, lp1);
        row.addView(ok, lp2);
        card.addView(row, rl);

        later.setOnClickListener(v -> ConfirmDeliveryReceiver.later(app, x));
        ok.setOnClickListener(v -> {
            dismiss();
            if (x.getString("token") != null) ConfirmDeliveryReceiver.confirm(app, x, null);
            else {
                Intent open = new Intent(Intent.ACTION_VIEW, PopupMessagingService.popupUri(x.getString("link")), app, MainActivity.class);
                open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
                try { app.startActivity(open); } catch (Exception ignored) { }
            }
        });

        int type = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY : WindowManager.LayoutParams.TYPE_PHONE;
        int w = Math.min(app.getResources().getDisplayMetrics().widthPixels - dp(app, 32), dp(app, 420));
        WindowManager.LayoutParams wl = new WindowManager.LayoutParams(w, WindowManager.LayoutParams.WRAP_CONTENT, type,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_DIM_BEHIND
                | WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON,
            PixelFormat.TRANSLUCENT);
        wl.gravity = Gravity.CENTER;
        wl.dimAmount = 0.35f;
        wl.windowAnimations = android.R.style.Animation_Dialog;
        try {
            ((WindowManager) app.getSystemService(Context.WINDOW_SERVICE)).addView(card, wl);
            current = card;
        } catch (Exception ignored) { /* permission removed meanwhile: the notification is still there */ }
    }
}
