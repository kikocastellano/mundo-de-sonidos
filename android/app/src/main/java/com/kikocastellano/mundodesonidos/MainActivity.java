package com.kikocastellano.mundodesonidos;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PremiumCachePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
