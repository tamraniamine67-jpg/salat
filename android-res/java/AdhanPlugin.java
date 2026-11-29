package ma.family.salat;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** The app gives the moments and the sound choices here; AdhanReceiver / AdhanService ring, even when the app is closed. */
@CapacitorPlugin(name = "Adhan")
public class AdhanPlugin extends Plugin {
    static AdhanPlugin me;

    @Override
    public void load() { me = this; }

    static void state(boolean playing, String title) {
        AdhanPlugin p = me;
        if (p == null) return;
        try { p.notifyListeners("state", new JSObject().put("playing", playing).put("title", title)); } catch (Exception e) { /* app closed */ }
    }

    private SharedPreferences.Editor sound(PluginCall c) {
        SharedPreferences.Editor e = AdhanReceiver.prefs(getContext()).edit();
        if (c.getInt("vol") != null) e.putInt("vol", Math.max(0, Math.min(100, c.getInt("vol"))));
        if (c.getBoolean("mute") != null) e.putBoolean("mute", c.getBoolean("mute"));
        if (c.getInt("dur") != null) e.putInt("dur", Math.max(0, c.getInt("dur")));
        return e;
    }

    @PluginMethod
    public void schedule(PluginCall c) {
        SharedPreferences.Editor e = sound(c);
        e.putString("events", c.getString("events", "[]"));
        for (String n : new String[] {"lStop", "lDone", "lChan", "lNotif"}) if (c.getString(n) != null) e.putString(n, c.getString(n));
        e.commit();
        AdhanReceiver.channels(getContext());
        AdhanReceiver.schedule(getContext());
        c.resolve();
    }

    @PluginMethod
    public void setSound(PluginCall c) { sound(c).commit(); AdhanService.volumeChanged(); c.resolve(); }

    @PluginMethod
    public void test(PluginCall c) {
        Context x = getContext();
        try {
            ContextCompat.startForegroundService(x, new Intent(x, AdhanService.class).putExtra("title", "🕌 " + c.getString("title", "Salat")));
            c.resolve();
        } catch (Exception e) { c.reject(String.valueOf(e.getMessage())); }
    }

    @PluginMethod
    public void stop(PluginCall c) { AdhanService.stopNow(); c.resolve(); }

    @PluginMethod
    public void status(PluginCall c) { c.resolve(new JSObject().put("playing", AdhanService.live != null).put("title", AdhanService.liveTitle)); }

    @PluginMethod
    public void takePending(PluginCall c) {
        SharedPreferences p = AdhanReceiver.prefs(getContext());
        String l = p.getString("pending", "[]");
        p.edit().putString("pending", "[]").commit();
        c.resolve(new JSObject().put("list", l));
    }
}
