package ma.family.salat;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

import org.json.JSONArray;
import org.json.JSONObject;

/** The adhan clock: always one alarm, for the next prayer. At the moment it starts AdhanService (sound) or shows a simple alert, then sets the next one. */
public class AdhanReceiver extends BroadcastReceiver {
    static final String ADHAN = "ma.family.salat.ADHAN", STOP = "ma.family.salat.ADHAN_STOP", DONE = "ma.family.salat.ADHAN_DONE";
    static final String CH_ADHAN = "adhan_own", CH_ALERT = "adhan_alert";
    static final int NOTE = 4711;

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("salat_adhan", Context.MODE_PRIVATE); }

    @Override
    public void onReceive(Context ctx, Intent in) {
        String a = in.getAction() == null ? "" : in.getAction();
        if (ADHAN.equals(a)) { fire(ctx); schedule(ctx); return; }
        if (STOP.equals(a)) { AdhanService.stopNow(); return; }
        if (DONE.equals(a)) {
            AdhanService.stopNow();
            NotificationManagerCompat.from(ctx).cancel(NOTE);
            try {
                JSONArray l = new JSONArray(prefs(ctx).getString("pending", "[]"));
                l.put(new JSONObject().put("day", in.getStringExtra("day")).put("k", in.getStringExtra("k")));
                prefs(ctx).edit().putString("pending", l.toString()).commit();
            } catch (Exception e) { /* keep going */ }
            return;
        }
        schedule(ctx);   // phone restarted, app updated, clock or time zone changed
    }

    static JSONArray events(Context ctx) { try { return new JSONArray(prefs(ctx).getString("events", "[]")); } catch (Exception e) { return new JSONArray(); } }

    /** what must ring now: the newest event of the last 10 minutes not rung yet */
    static void fire(Context ctx) {
        long now = System.currentTimeMillis(), last = prefs(ctx).getLong("rung", 0);
        JSONArray l = events(ctx);
        JSONObject hit = null;
        for (int i = 0; i < l.length(); i++) {
            JSONObject e = l.optJSONObject(i);
            long t = e == null ? 0 : e.optLong("t");
            if (t > last && t <= now + 2000 && now - t < 10 * 60000L) hit = e;
        }
        if (hit == null) return;
        prefs(ctx).edit().putLong("rung", hit.optLong("t")).commit();
        boolean mute = prefs(ctx).getBoolean("mute", false);
        boolean sound = "adhan".equals(hit.optString("mode", "adhan")) && !mute && prefs(ctx).getInt("vol", 80) > 0;
        if (sound) {
            try {
                ContextCompat.startForegroundService(ctx, new Intent(ctx, AdhanService.class).putExtra("k", hit.optString("k")).putExtra("day", hit.optString("day")).putExtra("title", hit.optString("title")).putExtra("body", hit.optString("body")));
                return;
            } catch (Exception e) { /* the phone refused the sound: at least the alert */ }
        }
        show(ctx, note(ctx, hit.optString("title"), hit.optString("body"), hit.optString("k"), hit.optString("day"), false, mute ? CH_ADHAN : CH_ALERT));
    }

    static void show(Context ctx, Notification n) { try { NotificationManagerCompat.from(ctx).notify(NOTE, n); } catch (SecurityException e) { /* not allowed */ } }

    static void channels(Context ctx) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        NotificationChannel a = new NotificationChannel(CH_ADHAN, prefs(ctx).getString("lChan", "L-adan"), NotificationManager.IMPORTANCE_HIGH);
        a.setSound(null, null);
        a.enableVibration(true);
        a.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        NotificationChannel b = new NotificationChannel(CH_ALERT, prefs(ctx).getString("lNotif", "Tanbih"), NotificationManager.IMPORTANCE_HIGH);
        b.enableVibration(true);
        b.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(a);
        nm.createNotificationChannel(b);
    }

    static PendingIntent action(Context ctx, int code, String a, String k, String day) {
        Intent i = new Intent(ctx, AdhanReceiver.class).setAction(a).putExtra("k", k).putExtra("day", day);
        return PendingIntent.getBroadcast(ctx, code, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    static Notification note(Context ctx, String title, String body, String k, String day, boolean playing, String channel) {
        channels(ctx);
        PendingIntent open = PendingIntent.getActivity(ctx, 21, new Intent(ctx, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, channel).setSmallIcon(R.drawable.ic_stat_salat).setColor(0xFF34D399).setContentTitle(title).setContentText(body)
            .setPriority(NotificationCompat.PRIORITY_HIGH).setCategory(NotificationCompat.CATEGORY_ALARM).setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(open).setOngoing(playing).setAutoCancel(!playing).setOnlyAlertOnce(true);
        if (Build.VERSION.SDK_INT >= 31) b.setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE);
        if (playing) b.addAction(0, prefs(ctx).getString("lStop", "Wqqef"), action(ctx, 22, STOP, k, day)).setDeleteIntent(action(ctx, 22, STOP, k, day));
        if (day != null && day.length() == 10) b.addAction(0, prefs(ctx).getString("lDone", "Sallit"), action(ctx, 23, DONE, k, day));
        return b.build();
    }

    static void schedule(Context ctx) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = PendingIntent.getBroadcast(ctx, 20, new Intent(ctx, AdhanReceiver.class).setAction(ADHAN), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        long now = System.currentTimeMillis(), next = 0;
        JSONArray l = events(ctx);
        for (int i = 0; i < l.length(); i++) {
            JSONObject e = l.optJSONObject(i);
            long t = e == null ? 0 : e.optLong("t");
            if (t > now && (next == 0 || t < next)) next = t;
        }
        if (next == 0) { am.cancel(pi); return; }
        try {
            if (Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()) {
                PendingIntent show = PendingIntent.getActivity(ctx, 24, new Intent(ctx, MainActivity.class), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
                am.setAlarmClock(new AlarmManager.AlarmClockInfo(next, show), pi);   // like a real alarm clock: battery saving cannot delay it
            } else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pi);
        } catch (SecurityException e) { am.set(AlarmManager.RTC_WAKEUP, next, pi); }
    }
}
