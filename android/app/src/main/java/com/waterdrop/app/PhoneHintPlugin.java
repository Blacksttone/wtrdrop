package com.waterdrop.app;

import android.app.Activity;
import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.identity.GetPhoneNumberHintIntentRequest;
import com.google.android.gms.auth.api.identity.Identity;

/**
 * Android "Phone Number Hint": shows the SIM's phone number(s) and lets the person tap one.
 * No SMS or phone permission is needed; nothing is shared unless they pick a number.
 */
@CapacitorPlugin(name = "WdPhoneHint")
public class PhoneHintPlugin extends Plugin {
    private ActivityResultLauncher<IntentSenderRequest> launcher;
    private PluginCall pending;

    @Override
    public void load() {
        launcher = getActivity().registerForActivityResult(new ActivityResultContracts.StartIntentSenderForResult(), this::onResult);
    }

    @PluginMethod
    public void pick(PluginCall call) {
        if (pending != null) { call.reject("Already open", "busy"); return; }
        GetPhoneNumberHintIntentRequest request = GetPhoneNumberHintIntentRequest.builder().build();
        Identity.getSignInClient(getActivity()).getPhoneNumberHintIntent(request)
            .addOnSuccessListener(pi -> {
                pending = call;
                try {
                    launcher.launch(new IntentSenderRequest.Builder(pi.getIntentSender()).build());
                } catch (Exception e) {
                    pending = null;
                    call.reject("Could not open the number picker", "failed");
                }
            })
            .addOnFailureListener(e -> call.reject("No phone number found on this phone", "unavailable"));
    }

    private void onResult(ActivityResult result) {
        PluginCall call = pending;
        pending = null;
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            call.reject("Cancelled", "cancelled");
            return;
        }
        try {
            String phone = Identity.getSignInClient(getActivity()).getPhoneNumberFromIntent(result.getData());
            JSObject o = new JSObject();
            o.put("phone", phone);
            call.resolve(o);
        } catch (Exception e) {
            call.reject("Could not read the number", "failed");
        }
    }
}
