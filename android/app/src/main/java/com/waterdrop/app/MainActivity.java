package com.waterdrop.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(WaterWidgetPlugin.class);
        registerPlugin(PopupPlugin.class);
        registerPlugin(GoogleSignInPlugin.class);
        super.onCreate(savedInstanceState);
        showOverLockIfPopup(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        showOverLockIfPopup(intent);
    }

    @Override
    public void onStop() {
        super.onStop();
        setOverLock(false); // only the delivery pop-up may show over the lock screen
    }

    private void showOverLockIfPopup(Intent intent) {
        Uri data = intent == null ? null : intent.getData();
        if (data != null && "popup".equals(data.getHost())) {
            setOverLock(true);
            android.app.NotificationManager nm = (android.app.NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            nm.cancel(PopupMessagingService.NOTIFICATION_ID);
        }
    }

    @SuppressWarnings("deprecation")
    private void setOverLock(boolean on) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(on);
            setTurnScreenOn(on);
        } else {
            int f = WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON;
            if (on) getWindow().addFlags(f); else getWindow().clearFlags(f);
        }
    }
}
