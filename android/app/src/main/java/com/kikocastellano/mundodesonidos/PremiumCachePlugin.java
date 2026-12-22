package com.kikocastellano.mundodesonidos;

import android.content.Context;
import android.content.SharedPreferences;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Caché privada de acceso offline; no es una prueba criptográfica de compra.
 *  Play Billing es la fuente de verdad al recuperar conexión. No guarda tokens ni datos infantiles.
 */
@CapacitorPlugin(name = "PremiumCache")
public class PremiumCachePlugin extends Plugin {
    private SharedPreferences prefs() {
        return getContext().getSharedPreferences("premium_entitlement", Context.MODE_PRIVATE);
    }

    @PluginMethod
    public void read(PluginCall call) {
        SharedPreferences p = prefs();
        JSObject result = new JSObject();
        result.put("known", p.contains("owned"));
        result.put("owned", p.getBoolean("owned", false));
        call.resolve(result);
    }

    @PluginMethod
    public void write(PluginCall call) {
        Boolean owned = call.getBoolean("owned");
        if (owned == null) {
            call.reject("Missing entitlement");
            return;
        }
        // commit() confirma que el valor se ha persistido antes de borrar la copia heredada.
        if (!prefs().edit().putBoolean("owned", owned).commit()) {
            call.reject("Could not save entitlement");
            return;
        }
        call.resolve();
    }
}
