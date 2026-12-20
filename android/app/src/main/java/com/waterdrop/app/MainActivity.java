package com.waterdrop.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(WaterWidgetPlugin.class);
        registerPlugin(PopupPlugin.class);
        registerPlugin(GoogleSignInPlugin.class);
        registerPlugin(PhoneHintPlugin.class);
        super.onCreate(savedInstanceState);
        clearPopupNotification(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        clearPopupNotification(intent);
    }

    private void clearPopupNotification(Intent intent) {
        Uri data = intent == null ? null : intent.getData();
        if (data != null && "popup".equals(data.getHost())) {
            android.app.NotificationManager nm = (android.app.NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            nm.cancel(PopupMessagingService.NOTIFICATION_ID);
        }
    }
}
