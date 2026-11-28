package ma.family.salat;

import android.content.Context;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** The app sends the prayer times / streak here; the home-screen widget reads them. */
@CapacitorPlugin(name = "SalatWidget")
public class SalatWidgetPlugin extends Plugin {
    @PluginMethod
    public void update(PluginCall call) {
        String data = call.getString("data");
        if (data == null) { call.reject("no data"); return; }
        getContext().getSharedPreferences("salat_widget", Context.MODE_PRIVATE).edit().putString("data", data).apply();
        SalatWidgetProvider.refresh(getContext());
        call.resolve();
    }
}
