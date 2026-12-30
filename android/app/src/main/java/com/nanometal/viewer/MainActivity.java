package com.nanometal.viewer;

import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends BridgeActivity {

    private final ExecutorService ioExecutor = Executors.newSingleThreadExecutor();
    private final Object fileLock = new Object();
    private File pendingFile = null;
    private String pendingFileName = null;
    private long pendingFileSize = 0;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) {
            webView.addJavascriptInterface(new NativeFileBridge(), "NanoMetalNative");
        }

        handleIncomingIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIncomingIntent(intent);
    }

    @Override
    public void onDestroy() {
        super.onDestroy();
        ioExecutor.shutdownNow();
    }

    private void handleIncomingIntent(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        Uri uri = null;

        if (Intent.ACTION_VIEW.equals(action)) {
            uri = intent.getData();
        } else if (Intent.ACTION_SEND.equals(action)) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                uri = intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri.class);
            } else {
                @SuppressWarnings("deprecation")
                Uri legacyUri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
                uri = legacyUri;
            }
        }

        if (uri == null) return;

        final Uri targetUri = uri;
        ioExecutor.execute(() -> {
            try {
                String displayName = resolveDisplayName(targetUri);
                File outFile = new File(getCacheDir(), "incoming_cad_model.bin");
                File tmpFile = new File(getCacheDir(), "incoming_cad_model.tmp");

                try (InputStream in = getContentResolver().openInputStream(targetUri);
                     FileOutputStream out = new FileOutputStream(tmpFile)) {
                    if (in == null) return;
                    byte[] buf = new byte[64 * 1024];
                    int read;
                    while ((read = in.read(buf)) != -1) {
                        out.write(buf, 0, read);
                    }
                    out.flush();
                }

                synchronized (fileLock) {
                    if (outFile.exists()) {
                        //noinspection ResultOfMethodCallIgnored
                        outFile.delete();
                    }
                    if (!tmpFile.renameTo(outFile)) {
                        outFile = tmpFile;
                    }
                    pendingFile = outFile;
                    pendingFileName = displayName;
                    pendingFileSize = outFile.length();
                }

                notifyWebViewIncomingFile();
            } catch (Exception ignored) {
                // Dosya okunamazsa sessizce yoksay
            }
        });
    }

    private String resolveDisplayName(Uri uri) {
        String name = null;
        if ("content".equalsIgnoreCase(uri.getScheme())) {
            try (Cursor cursor = getContentResolver().query(
                uri,
                new String[] { OpenableColumns.DISPLAY_NAME },
                null,
                null,
                null
            )) {
                if (cursor != null && cursor.moveToFirst()) {
                    int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                    if (idx >= 0) {
                        name = cursor.getString(idx);
                    }
                }
            } catch (Exception ignored) {
                // fallback aşağıda
            }
        }
        if (name == null || name.trim().isEmpty()) {
            name = uri.getLastPathSegment();
        }
        if (name != null) {
            int slash = Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\'));
            if (slash >= 0 && slash + 1 < name.length()) {
                name = name.substring(slash + 1);
            }
        }
        if (name == null || name.trim().isEmpty()) {
            return "model.ifc";
        }
        return name.trim();
    }

    private void notifyWebViewIncomingFile() {
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView == null) return;
        webView.post(() ->
            webView.evaluateJavascript(
                "window.dispatchEvent(new Event('nanometal-native-file'));",
                null
            )
        );
    }

    private class NativeFileBridge {

        @JavascriptInterface
        public boolean hasPendingFile() {
            synchronized (fileLock) {
                return pendingFile != null && pendingFile.exists() && pendingFileSize > 0;
            }
        }

        @JavascriptInterface
        public String getPendingFileName() {
            synchronized (fileLock) {
                return pendingFileName != null ? pendingFileName : "";
            }
        }

        @JavascriptInterface
        public long getPendingFileSize() {
            synchronized (fileLock) {
                return pendingFileSize;
            }
        }

        @JavascriptInterface
        public String readPendingFileChunk(long offset, int length) {
            synchronized (fileLock) {
                if (pendingFile == null || !pendingFile.exists() || offset < 0 || length <= 0) {
                    return "";
                }
                try (RandomAccessFile raf = new RandomAccessFile(pendingFile, "r")) {
                    long remaining = raf.length() - offset;
                    if (remaining <= 0) return "";
                    int toRead = (int) Math.min(length, remaining);
                    byte[] data = new byte[toRead];
                    raf.seek(offset);
                    raf.readFully(data);
                    return Base64.encodeToString(data, Base64.NO_WRAP);
                } catch (Exception e) {
                    return "";
                }
            }
        }

        @JavascriptInterface
        public void clearPendingFile() {
            synchronized (fileLock) {
                if (pendingFile != null && pendingFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    pendingFile.delete();
                }
                pendingFile = null;
                pendingFileName = null;
                pendingFileSize = 0;
            }
        }
    }
}
