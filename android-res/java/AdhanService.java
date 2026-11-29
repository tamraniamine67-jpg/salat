package ma.family.salat;

import android.app.Notification;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

/** Plays the adhan as an alarm (heard even in silent mode), with the volume chosen in the app. Stops for a phone call. */
public class AdhanService extends Service {
    static AdhanService live;
    static String liveTitle = "";
    private final Handler h = new Handler(Looper.getMainLooper());
    private MediaPlayer mp;
    private AudioManager am;
    private AudioFocusRequest focus;
    private final AudioManager.OnAudioFocusChangeListener onFocus = f -> { if (f == AudioManager.AUDIOFOCUS_LOSS || f == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) finish(); };
    private String k = "", day = "", title = "", body = "";
    private float fade = 0.1f;

    static void stopNow() { AdhanService s = live; if (s != null) s.h.post(s::finish); }
    static void volumeChanged() { AdhanService s = live; if (s != null) s.h.post(s::applyVolume); }

    @Override
    public IBinder onBind(Intent i) { return null; }

    @Override
    public int onStartCommand(Intent in, int flags, int id) {
        release();
        k = str(in, "k"); day = str(in, "day"); title = str(in, "title"); body = str(in, "body");
        Notification n = AdhanReceiver.note(this, title, body, k, day, true, AdhanReceiver.CH_ADHAN);
        if (Build.VERSION.SDK_INT >= 29) startForeground(AdhanReceiver.NOTE, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        else startForeground(AdhanReceiver.NOTE, n);
        live = this; liveTitle = title;
        try { play(); } catch (Exception e) { finish(); }
        return START_NOT_STICKY;
    }

    private static String str(Intent i, String n) { String s = i == null ? null : i.getStringExtra(n); return s == null ? "" : s; }

    private void play() throws Exception {
        am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        AudioAttributes at = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build();
        int ok;
        if (Build.VERSION.SDK_INT >= 26) {
            focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT).setAudioAttributes(at).setOnAudioFocusChangeListener(onFocus, h).build();
            ok = am.requestAudioFocus(focus);
        } else ok = am.requestAudioFocus(onFocus, AudioManager.STREAM_ALARM, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT);
        if (ok != AudioManager.AUDIOFOCUS_REQUEST_GRANTED || am.getMode() != AudioManager.MODE_NORMAL) { finish(); return; }   // in a call: only the notification
        mp = new MediaPlayer();
        mp.setAudioAttributes(at);
        mp.setWakeMode(getApplicationContext(), PowerManager.PARTIAL_WAKE_LOCK);
        mp.setDataSource(this, Uri.parse("android.resource://" + getPackageName() + "/" + R.raw.adhan));
        mp.setOnCompletionListener(m -> finish());
        mp.setOnErrorListener((m, a, b) -> { finish(); return true; });
        mp.prepare();
        fade = 0.1f;
        applyVolume();
        mp.start();
        h.post(step);
        AdhanPlugin.state(true, title);
    }

    /** fade in (2 s); when only the first part is wanted, fade out and stop */
    private final Runnable step = new Runnable() {
        @Override
        public void run() {
            if (mp == null) return;
            try {
                int pos = mp.getCurrentPosition(), dur = AdhanReceiver.prefs(AdhanService.this).getInt("dur", 0) * 1000;
                fade = Math.min(1f, 0.1f + pos / 2000f);
                if (dur > 0) {
                    if (pos >= dur) { finish(); return; }
                    fade = Math.min(fade, Math.max(0f, (dur - pos) / 3000f));
                }
                applyVolume();
            } catch (Exception e) { /* released */ }
            h.postDelayed(this, 150);
        }
    };

    private void applyVolume() {
        if (mp == null) return;
        SharedPreferences p = AdhanReceiver.prefs(this);
        float v = p.getBoolean("mute", false) ? 0f : p.getInt("vol", 80) / 100f;
        v = v * v * fade;
        try { mp.setVolume(v, v); } catch (Exception e) { /* released */ }
    }

    private void release() {
        h.removeCallbacks(step);
        if (mp != null) { try { mp.stop(); } catch (Exception e) { /* not started */ } mp.release(); mp = null; }
        if (am != null) {
            if (Build.VERSION.SDK_INT >= 26) { if (focus != null) am.abandonAudioFocusRequest(focus); } else am.abandonAudioFocus(onFocus);
        }
    }

    void finish() {
        if (live != this) return;
        live = null;
        release();
        AdhanPlugin.state(false, "");
        // the reminder stays (with "Sallit"), the sound is over
        boolean real = day.length() == 10;
        if (Build.VERSION.SDK_INT >= 24) stopForeground(real ? STOP_FOREGROUND_DETACH : STOP_FOREGROUND_REMOVE); else stopForeground(!real);
        if (real) AdhanReceiver.show(this, AdhanReceiver.note(this, title, body, k, day, false, AdhanReceiver.CH_ADHAN));
        stopSelf();
    }

    @Override
    public void onDestroy() {
        if (live == this) { live = null; AdhanPlugin.state(false, ""); }
        release();
        super.onDestroy();
    }
}
