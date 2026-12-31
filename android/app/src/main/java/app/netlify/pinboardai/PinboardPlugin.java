package app.netlify.pinboardai;

import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.webkit.MimeTypeMap;
import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricManager.Authenticators;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.core.content.IntentCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.ArrayList;
import java.util.List;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** What the web part of the app cannot do by itself: take in shared things, feed the widget, use the fingerprint reader. */
@CapacitorPlugin(name = "Pinboard")
public class PinboardPlugin extends Plugin {

    private static final long MAX_FILE = 25_000_000;
    private static final int MAX_FILES = 10;

    /** Arrived but not collected by the app yet. */
    private Intent waiting;

    @Override
    public void load() {
        Intent i = getActivity().getIntent();
        // Opened again from the list of recent apps: what was shared then has been handled.
        if (i != null && (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0) waiting = i;
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        waiting = intent;
        notifyListeners("incoming", new JSObject());
    }

    @PluginMethod
    public void take(PluginCall call) {
        final Intent i = waiting;
        waiting = null;
        getBridge().execute(() -> {
            try {
                call.resolve(read(i));
            } catch (Exception e) {
                call.reject("Could not open what was shared");
            }
        });
    }

    private JSObject read(Intent i) {
        JSObject out = new JSObject();
        if (i == null || i.getAction() == null) return out;
        String open = i.getStringExtra(PinboardWidget.OPEN);
        // Only the two places the widget leads to. Other apps can start this screen too.
        if (open != null && open.matches("add|reminders(\\?open=[A-Za-z0-9_-]{1,64})?")) {
            out.put("open", open);
            return out;
        }
        List<Uri> uris = new ArrayList<>();
        if (Intent.ACTION_SEND.equals(i.getAction())) {
            Uri u = IntentCompat.getParcelableExtra(i, Intent.EXTRA_STREAM, Uri.class);
            if (u != null) uris.add(u);
        } else if (Intent.ACTION_SEND_MULTIPLE.equals(i.getAction())) {
            List<Uri> l = IntentCompat.getParcelableArrayListExtra(i, Intent.EXTRA_STREAM, Uri.class);
            if (l != null) uris.addAll(l);
        } else return out;

        CharSequence text = i.getCharSequenceExtra(Intent.EXTRA_TEXT);
        String title = i.getStringExtra(Intent.EXTRA_SUBJECT);
        if (text != null) out.put("text", text.toString());
        if (title != null) out.put("title", title);

        File dir = new File(getContext().getCacheDir(), "shared");
        File[] old = dir.listFiles();
        if (old != null) for (File f : old) f.delete();
        dir.mkdirs();
        JSArray files = new JSArray();
        int skipped = Math.max(0, uris.size() - MAX_FILES);
        for (int n = 0; n < Math.min(uris.size(), MAX_FILES); n++) {
            JSObject f = copy(uris.get(n), new File(dir, "file" + n), i.getType());
            if (f == null) skipped++;
            else files.put(f);
        }
        out.put("files", files);
        out.put("skipped", skipped);
        return out;
    }

    /** Copies one shared file into the app. Returns null when it cannot be read or is too big. */
    private JSObject copy(Uri uri, File to, String fallbackType) {
        // Never a path, and never one of our own files: another app could use that to read them back out.
        if (!ContentResolver.SCHEME_CONTENT.equals(uri.getScheme()) || uri.getAuthority() == null || uri.getAuthority().startsWith(getContext().getPackageName())) return null;
        ContentResolver r = getContext().getContentResolver();
        String mime = r.getType(uri);
        if (mime == null) mime = fallbackType == null || fallbackType.contains("*") ? "application/octet-stream" : fallbackType;
        String name = null;
        try (Cursor c = r.query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst()) name = c.getString(0);
        } catch (Exception ignored) {}
        if (name == null || name.isEmpty()) {
            String ext = MimeTypeMap.getSingleton().getExtensionFromMimeType(mime);
            name = "Shared" + (ext == null ? "" : "." + ext);
        }
        try (InputStream in = r.openInputStream(uri); OutputStream out = new FileOutputStream(to)) {
            if (in == null) return null;
            byte[] buf = new byte[65536];
            long size = 0;
            for (int n; (n = in.read(buf)) > 0; ) {
                size += n;
                if (size > MAX_FILE) { to.delete(); return null; }
                out.write(buf, 0, n);
            }
        } catch (Exception e) {
            to.delete();
            return null;
        }
        JSObject f = new JSObject();
        f.put("path", Uri.fromFile(to).toString());
        f.put("name", name);
        f.put("mime", mime);
        return f;
    }

    @PluginMethod
    public void widget(PluginCall call) {
        PinboardWidget.save(getContext(), call.getString("items", "[]"));
        call.resolve();
    }

    // ── Fingerprint or face ──
    // The notes password is sealed with a key that never leaves the phone's secure hardware and only works
    // right after a fingerprint or face is recognised. A new fingerprint on the phone makes the key useless.

    private static final String KEY = "pinboard.notes";

    private SharedPreferences store() {
        return getContext().getSharedPreferences("notes_password", Context.MODE_PRIVATE);
    }

    private SecretKey key(boolean make) throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (!make) return (SecretKey) ks.getKey(KEY, null);
        KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        g.init(new KeyGenParameterSpec.Builder(KEY, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setUserAuthenticationRequired(true)
            .setInvalidatedByBiometricEnrollment(true)
            .build());
        return g.generateKey();
    }

    private void forget() {
        store().edit().clear().apply();
        try {
            KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
            ks.load(null);
            ks.deleteEntry(KEY);
        } catch (Exception ignored) {}
    }

    @PluginMethod
    public void bioReady(PluginCall call) {
        JSObject o = new JSObject();
        boolean ready = BiometricManager.from(getContext()).canAuthenticate(Authenticators.BIOMETRIC_STRONG) == BiometricManager.BIOMETRIC_SUCCESS;
        o.put("ready", ready);
        o.put("saved", ready && store().contains("data"));
        call.resolve(o);
    }

    @PluginMethod
    public void bioSave(PluginCall call) {
        final String secret = call.getString("secret");
        if (secret == null) { call.reject("Nothing to save"); return; }
        try {
            forget();
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.ENCRYPT_MODE, key(true));
            ask(call, "Turn on fingerprint unlock", c, (done) -> {
                byte[] data = done.doFinal(secret.getBytes(StandardCharsets.UTF_8));
                store().edit().putString("iv", Base64.encodeToString(done.getIV(), Base64.NO_WRAP)).putString("data", Base64.encodeToString(data, Base64.NO_WRAP)).apply();
                call.resolve();
            });
        } catch (Exception e) {
            call.reject("Not available on this phone");
        }
    }

    @PluginMethod
    public void bioRead(PluginCall call) {
        String iv = store().getString("iv", null), data = store().getString("data", null);
        if (iv == null || data == null) { call.reject("Not turned on"); return; }
        try {
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, key(false), new GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)));
            ask(call, "Open locked notes", c, (done) -> {
                JSObject o = new JSObject();
                o.put("secret", new String(done.doFinal(Base64.decode(data, Base64.NO_WRAP)), StandardCharsets.UTF_8));
                call.resolve(o);
            });
        } catch (KeyPermanentlyInvalidatedException e) {
            forget();
            call.reject("The fingerprints on this phone changed");
        } catch (Exception e) {
            call.reject("Not available on this phone");
        }
    }

    @PluginMethod
    public void bioClear(PluginCall call) {
        forget();
        call.resolve();
    }

    private interface Use { void run(Cipher c) throws Exception; }

    private void ask(PluginCall call, String title, Cipher cipher, Use use) {
        getActivity().runOnUiThread(() -> {
            BiometricPrompt p = new BiometricPrompt(getActivity(), ContextCompat.getMainExecutor(getContext()), new BiometricPrompt.AuthenticationCallback() {
                @Override
                public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                    try {
                        use.run(result.getCryptoObject().getCipher());
                    } catch (Exception e) {
                        call.reject("That did not work");
                    }
                }

                @Override
                public void onAuthenticationError(int code, @NonNull CharSequence message) {
                    call.reject(message.toString());
                }
            });
            p.authenticate(new BiometricPrompt.PromptInfo.Builder().setTitle(title).setNegativeButtonText("Use the password").setAllowedAuthenticators(Authenticators.BIOMETRIC_STRONG).build(), new BiometricPrompt.CryptoObject(cipher));
        });
    }
}
