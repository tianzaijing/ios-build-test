package com.lijin.renqing;

import android.content.Intent;
import android.content.ContentValues;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.Locale;

@CapacitorPlugin(name = "BackupImport")
public class BackupImportPlugin extends Plugin {

    private static final int MAX_BYTES = 50 * 1024 * 1024;

    @PluginMethod
    public void saveAndShareBackup(PluginCall call) {
        String filename = call.getString("name");
        String encoded = call.getString("base64");
        if (filename == null || !filename.toLowerCase(Locale.ROOT).endsWith(".json") || encoded == null) {
            call.reject("A named JSON backup is required.");
            return;
        }
        final byte[] data;
        try { data = Base64.decode(encoded, Base64.NO_WRAP); }
        catch (Exception error) { call.reject("The backup data could not be decoded.", error); return; }
        if (data.length == 0 || data.length > MAX_BYTES) {
            call.reject("The backup is empty or larger than 50 MB.");
            return;
        }

        Uri uri;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, filename);
                values.put(MediaStore.Downloads.MIME_TYPE, "application/json");
                values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/人情账簿备份");
                values.put(MediaStore.Downloads.IS_PENDING, 1);
                uri = getContext().getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) throw new IllegalStateException("Android could not create a Downloads backup file.");
                try (java.io.OutputStream output = getContext().getContentResolver().openOutputStream(uri, "w")) {
                    if (output == null) throw new IllegalStateException("Android could not write the Downloads backup file.");
                    output.write(data);
                }
                values.clear();
                values.put(MediaStore.Downloads.IS_PENDING, 0);
                getContext().getContentResolver().update(uri, values, null, null);
            } else {
                File directory = new File(getContext().getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "人情账簿备份");
                if (!directory.exists() && !directory.mkdirs()) throw new IllegalStateException("Android could not create the local backup folder.");
                File file = new File(directory, filename);
                try (FileOutputStream output = new FileOutputStream(file)) { output.write(data); }
                uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
            }
        } catch (Exception error) {
            call.reject("The local backup file could not be saved: " + error.getMessage(), error);
            return;
        }

        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType("application/json");
        send.putExtra(Intent.EXTRA_SUBJECT, "人情账簿完整备份");
        send.putExtra(Intent.EXTRA_STREAM, uri);
        send.setClipData(android.content.ClipData.newRawUri(filename, uri));
        send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        Intent chooser = Intent.createChooser(send, "选择夸克、百度网盘或其他应用分享备份");
        startActivityForResult(call, chooser, "handleShareBackupResult");
    }

    @ActivityCallback
    private void handleShareBackupResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() == android.app.Activity.RESULT_CANCELED) {
            call.reject("Share canceled; the local backup remains saved.");
            return;
        }
        JSObject response = new JSObject();
        response.put("saved", true);
        response.put("location", "Downloads/人情账簿备份");
        call.resolve(response);
    }

    @PluginMethod
    public void pickBackup(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        // Some cloud-drive document providers do not advertise JSON separately.
        // The app validates the selected filename, size and backup structure.
        intent.setType("*/*");
        intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[] {
            "application/json", "application/*+json", "text/plain", "application/octet-stream"
        });
        startActivityForResult(call, intent, "handleBackupResult");
    }

    @ActivityCallback
    private void handleBackupResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != android.app.Activity.RESULT_OK || result.getData() == null) {
            call.reject("Import canceled");
            return;
        }

        Uri uri = result.getData().getData();
        if (uri == null) {
            call.reject("The selected backup file could not be opened.");
            return;
        }

        String filename = "人情账簿完整备份.json";
        try (Cursor cursor = getContext().getContentResolver().query(uri, null, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int column = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (column >= 0) {
                    String displayName = cursor.getString(column);
                    if (displayName != null && !displayName.isEmpty()) filename = displayName;
                }
            }
        } catch (Exception ignored) {}

        String mime = getContext().getContentResolver().getType(uri);
        String lowerName = filename.toLowerCase(Locale.ROOT);
        if (!lowerName.endsWith(".json") && (mime == null || (!mime.equalsIgnoreCase("application/json") && !mime.toLowerCase(Locale.ROOT).endsWith("+json")))) {
            call.reject("Please select an 人情账簿 JSON backup (.json).");
            return;
        }

        try (InputStream input = getContext().getContentResolver().openInputStream(uri); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            if (input == null) {
                call.reject("The selected backup file is not readable.");
                return;
            }
            byte[] buffer = new byte[16 * 1024];
            int count;
            while ((count = input.read(buffer)) != -1) {
                if (output.size() + count > MAX_BYTES) {
                    call.reject("The selected backup exceeds 50 MB.");
                    return;
                }
                output.write(buffer, 0, count);
            }
            byte[] data = output.toByteArray();
            if (data.length == 0) {
                call.reject("The selected backup file is empty.");
                return;
            }
            JSObject payload = new JSObject();
            payload.put("name", filename);
            payload.put("mimeType", mime == null ? "application/json" : mime);
            payload.put("size", data.length);
            payload.put("base64", Base64.encodeToString(data, Base64.NO_WRAP));
            call.resolve(payload);
        } catch (Exception error) {
            call.reject("Unable to read the selected backup: " + error.getMessage(), error);
        }
    }
}
