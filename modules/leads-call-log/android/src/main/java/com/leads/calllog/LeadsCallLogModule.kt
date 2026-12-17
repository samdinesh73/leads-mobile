package com.leads.calllog

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.CallLog
import android.provider.MediaStore
import android.provider.OpenableColumns
import androidx.core.content.ContextCompat
import androidx.documentfile.provider.DocumentFile
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileOutputStream
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import kotlin.math.abs

class LeadsCallLogModule : Module() {
  private var pendingFolderPromise: Promise? = null
  private var pendingAudioPromise: Promise? = null

  companion object {
    private const val REQ_PICK_FOLDER = 9401
    private const val REQ_PICK_AUDIO = 9402
    private val AUDIO_EXTS = setOf("m4a", "mp3", "amr", "wav", "aac", "3gp", "ogg", "opus")
  }

  private data class AudioCandidate(
    val uriString: String,
    val name: String,
    val mimeType: String,
    val size: Long,
    val lastModifiedMs: Long
  )

  override fun definition() = ModuleDefinition {
    Name("LeadsCallLog")

    Function("hasCallLogPermission") {
      val ctx = appContext.reactContext ?: return@Function false
      ContextCompat.checkSelfPermission(
        ctx,
        Manifest.permission.READ_CALL_LOG
      ) == PackageManager.PERMISSION_GRANTED
    }

    AsyncFunction("getRecentCalls") { limit: Int ->
      val ctx = appContext.reactContext
        ?: throw IllegalStateException("React context unavailable")

      val granted = ContextCompat.checkSelfPermission(
        ctx,
        Manifest.permission.READ_CALL_LOG
      ) == PackageManager.PERMISSION_GRANTED

      if (!granted) {
        throw SecurityException("READ_CALL_LOG permission not granted")
      }

      readCallLogs(ctx, limit.coerceIn(1, 200), null, 0L)
    }

    AsyncFunction("getLatestCallForNumber") { phoneNumber: String, sinceTimestampMs: Double ->
      val ctx = appContext.reactContext
        ?: throw IllegalStateException("React context unavailable")

      val granted = ContextCompat.checkSelfPermission(
        ctx,
        Manifest.permission.READ_CALL_LOG
      ) == PackageManager.PERMISSION_GRANTED

      if (!granted) {
        return@AsyncFunction null
      }

      val results = readCallLogs(
        ctx = ctx,
        limit = 30,
        targetPhone = phoneNumber,
        sinceMs = sinceTimestampMs.toLong()
      )
      results.firstOrNull()
    }

    AsyncFunction("openDialer") { phoneNumber: String ->
      val activity = appContext.currentActivity
        ?: throw IllegalStateException("No active Android activity")
      val cleaned = phoneNumber.replace(Regex("[^+\\d]"), "")
      val intent = Intent(Intent.ACTION_DIAL, Uri.parse("tel:$cleaned"))
      activity.startActivity(intent)
      true
    }

    AsyncFunction("pickRecordingFolder") { promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.reject("ERR_NO_ACTIVITY", "No active Android activity", null)
        return@AsyncFunction
      }
      pendingFolderPromise?.resolve(null)
      pendingFolderPromise = promise
      val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        addFlags(Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
      }
      activity.startActivityForResult(intent, REQ_PICK_FOLDER)
    }

    AsyncFunction("pickAudioFile") { promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.reject("ERR_NO_ACTIVITY", "No active Android activity", null)
        return@AsyncFunction
      }
      pendingAudioPromise?.resolve(null)
      pendingAudioPromise = promise
      val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
        addCategory(Intent.CATEGORY_OPENABLE)
        type = "audio/*"
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      }
      activity.startActivityForResult(intent, REQ_PICK_AUDIO)
    }

    AsyncFunction("listRecordingsInLocation") { location: String, limit: Int ->
      val ctx = appContext.reactContext
        ?: throw IllegalStateException("React context unavailable")
      val items = collectAudioCandidates(ctx, location)
        .sortedByDescending { it.lastModifiedMs }
        .take(limit.coerceIn(1, 100))

      items.map {
        mapOf(
          "uri" to it.uriString,
          "name" to it.name,
          "mimeType" to it.mimeType,
          "size" to it.size.toDouble(),
          "lastModifiedMs" to it.lastModifiedMs.toDouble()
        )
      }
    }

    AsyncFunction("findMatchingRecording") { phoneNumber: String, callTimestampMs: Double, location: String ->
      val ctx = appContext.reactContext
        ?: throw IllegalStateException("React context unavailable")
      val candidates = collectAudioCandidates(ctx, location)
      if (candidates.isEmpty()) {
        return@AsyncFunction null
      }

      val targetTail = normalizeTail(phoneNumber)
      val callMs = callTimestampMs.toLong()
      val best = pickBestMatchingRecording(candidates, targetTail, callMs)
        ?: return@AsyncFunction null

      copyCandidateToCache(ctx, best)
    }

    AsyncFunction("prepareRecordingForUpload") { sourceUriOrPath: String ->
      val ctx = appContext.reactContext
        ?: throw IllegalStateException("React context unavailable")

      if (sourceUriOrPath.startsWith("content://") || sourceUriOrPath.startsWith("file://")) {
        val uri = Uri.parse(sourceUriOrPath)
        val info = queryUriInfo(ctx, uri)
        copyUriToCache(ctx, uri, info.first, info.second, info.third)
      } else {
        val file = File(sourceUriOrPath)
        if (!file.exists()) {
          throw IllegalStateException("Recording file does not exist")
        }
        val candidate = AudioCandidate(
          uriString = Uri.fromFile(file).toString(),
          name = file.name,
          mimeType = guessMimeType(file.name),
          size = file.length(),
          lastModifiedMs = file.lastModified()
        )
        copyCandidateToCache(ctx, candidate)
      }
    }

    OnActivityResult { activity, payload ->
      if (payload.requestCode == REQ_PICK_FOLDER) {
        val promise = pendingFolderPromise
        pendingFolderPromise = null
        if (promise == null) return@OnActivityResult

        val uri = payload.data?.data
        if (payload.resultCode == Activity.RESULT_OK && uri != null) {
          try {
            activity.contentResolver.takePersistableUriPermission(
              uri,
              Intent.FLAG_GRANT_READ_URI_PERMISSION
            )
          } catch (_: Exception) {
          }
          val folderName = DocumentFile.fromTreeUri(activity, uri)?.name
            ?: uri.lastPathSegment
            ?: "Selected Folder"
          promise.resolve(
            mapOf(
              "uri" to uri.toString(),
              "name" to folderName
            )
          )
        } else {
          promise.resolve(null)
        }
      } else if (payload.requestCode == REQ_PICK_AUDIO) {
        val promise = pendingAudioPromise
        pendingAudioPromise = null
        if (promise == null) return@OnActivityResult

        val uri = payload.data?.data
        if (payload.resultCode == Activity.RESULT_OK && uri != null) {
          try {
            val info = queryUriInfo(activity, uri)
            val copied = copyUriToCache(activity, uri, info.first, info.second, info.third)
            promise.resolve(copied)
          } catch (e: Exception) {
            promise.reject("ERR_AUDIO_PICK", e.message, e)
          }
        } else {
          promise.resolve(null)
        }
      }
    }
  }

  private fun normalizeTail(raw: String?): String {
    val digits = (raw ?: "").replace(Regex("\\D"), "")
    return if (digits.length > 10) digits.substring(digits.length - 10) else digits
  }

  private fun isAudioFileName(name: String?): Boolean {
    if (name.isNullOrBlank()) return false
    val ext = name.substringAfterLast('.', "").lowercase(Locale.US)
    return AUDIO_EXTS.contains(ext)
  }

  private fun guessMimeType(name: String): String {
    return when (name.substringAfterLast('.', "").lowercase(Locale.US)) {
      "mp3" -> "audio/mpeg"
      "wav" -> "audio/wav"
      "amr" -> "audio/amr"
      "ogg", "opus" -> "audio/ogg"
      "3gp" -> "audio/3gpp"
      "aac" -> "audio/aac"
      else -> "audio/mp4"
    }
  }

  private fun pickBestMatchingRecording(
    candidates: List<AudioCandidate>,
    targetTail: String,
    callMs: Long
  ): AudioCandidate? {
    if (targetTail.length >= 7) {
      val phoneMatches = candidates.filter { cand ->
        val fileDigits = cand.name.replace(Regex("\\D"), "")
        fileDigits.contains(targetTail)
      }
      if (phoneMatches.isNotEmpty()) {
        // Prefer recording closest to call timestamp within 12 hours
        val closeMatch = phoneMatches
          .filter { abs(it.lastModifiedMs - callMs) <= 12L * 60L * 60L * 1000L }
          .minByOrNull { abs(it.lastModifiedMs - callMs) }
        if (closeMatch != null) return closeMatch
        return phoneMatches.minByOrNull { abs(it.lastModifiedMs - callMs) }
      }
    }

    // Fallback: timestamp match within +-10 minutes (for contact-named recordings)
    return candidates
      .filter { abs(it.lastModifiedMs - callMs) <= 10L * 60L * 1000L }
      .minByOrNull { abs(it.lastModifiedMs - callMs) }
  }

  private fun collectAudioCandidates(ctx: Context, rawLocation: String): List<AudioCandidate> {
    val location = rawLocation.trim().ifEmpty { "Recordings/Record/Call" }
    val seen = HashSet<String>()
    val results = mutableListOf<AudioCandidate>()

    if (location.startsWith("content://")) {
      try {
        val treeUri = Uri.parse(location)
        val dir = DocumentFile.fromTreeUri(ctx, treeUri)
        dir?.listFiles()?.forEach { doc ->
          if (doc.isFile) {
            val name = doc.name ?: return@forEach
            if (isAudioFileName(name)) {
              val uriStr = doc.uri.toString()
              if (seen.add(name + "_" + doc.lastModified())) {
                results.add(
                  AudioCandidate(
                    uriString = uriStr,
                    name = name,
                    mimeType = doc.type ?: guessMimeType(name),
                    size = doc.length(),
                    lastModifiedMs = doc.lastModified()
                  )
                )
              }
            }
          }
        }
      } catch (_: Exception) {
      }
      return results
    }

    // 1) Direct filesystem scan (works on Android <= 10 or permitted paths)
    val cleanRel = location
      .removePrefix("/storage/emulated/0/")
      .removePrefix("/sdcard/")
      .trim('/')
    val directDir = if (location.startsWith("/")) {
      File(location)
    } else {
      File(Environment.getExternalStorageDirectory(), cleanRel)
    }

    if (directDir.exists() && directDir.isDirectory) {
      directDir.listFiles()?.forEach { file ->
        if (file.isFile && isAudioFileName(file.name)) {
          val key = file.name + "_" + file.lastModified()
          if (seen.add(key)) {
            results.add(
              AudioCandidate(
                uriString = Uri.fromFile(file).toString(),
                name = file.name,
                mimeType = guessMimeType(file.name),
                size = file.length(),
                lastModifiedMs = file.lastModified()
              )
            )
          }
        }
      }
    }

    // 2) MediaStore Audio scan (works on Android 10-15 with READ_MEDIA_AUDIO)
    try {
      val cols = mutableListOf(
        MediaStore.Audio.Media._ID,
        MediaStore.Audio.Media.DISPLAY_NAME,
        MediaStore.Audio.Media.MIME_TYPE,
        MediaStore.Audio.Media.SIZE,
        MediaStore.Audio.Media.DATE_MODIFIED,
        MediaStore.Audio.Media.DATA
      )
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        cols.add(MediaStore.Audio.Media.RELATIVE_PATH)
      }

      val cursor = ctx.contentResolver.query(
        MediaStore.Audio.Media.EXTERNAL_CONTENT_URI,
        cols.toTypedArray(),
        null,
        null,
        "${MediaStore.Audio.Media.DATE_MODIFIED} DESC"
      )

      cursor?.use { c ->
        val idxId = c.getColumnIndex(MediaStore.Audio.Media._ID)
        val idxName = c.getColumnIndex(MediaStore.Audio.Media.DISPLAY_NAME)
        val idxMime = c.getColumnIndex(MediaStore.Audio.Media.MIME_TYPE)
        val idxSize = c.getColumnIndex(MediaStore.Audio.Media.SIZE)
        val idxMod = c.getColumnIndex(MediaStore.Audio.Media.DATE_MODIFIED)
        val idxData = c.getColumnIndex(MediaStore.Audio.Media.DATA)
        val idxRel = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          c.getColumnIndex(MediaStore.Audio.Media.RELATIVE_PATH)
        } else -1

        val needle = cleanRel.lowercase(Locale.US)
        var scanned = 0
        while (c.moveToNext() && scanned < 300) {
          scanned++
          val name = if (idxName >= 0) c.getString(idxName) ?: "" else ""
          if (!isAudioFileName(name)) continue

          val relPath = if (idxRel >= 0) c.getString(idxRel) ?: "" else ""
          val dataPath = if (idxData >= 0) c.getString(idxData) ?: "" else ""
          val pathCombined = "$relPath $dataPath".lowercase(Locale.US)

          if (needle.isNotEmpty() && !pathCombined.contains(needle)) {
            continue
          }

          val id = if (idxId >= 0) c.getLong(idxId) else continue
          val modSecs = if (idxMod >= 0) c.getLong(idxMod) else 0L
          val modMs = modSecs * 1000L
          val size = if (idxSize >= 0) c.getLong(idxSize) else 0L
          val mime = if (idxMime >= 0) c.getString(idxMime) ?: guessMimeType(name) else guessMimeType(name)
          val contentUri = Uri.withAppendedPath(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, id.toString())

          val key = "${name}_${modMs}"
          if (seen.add(key)) {
            results.add(
              AudioCandidate(
                uriString = contentUri.toString(),
                name = name,
                mimeType = mime,
                size = size,
                lastModifiedMs = modMs
              )
            )
          }
        }
      }
    } catch (_: Exception) {
    }

    return results
  }

  private fun queryUriInfo(ctx: Context, uri: Uri): Triple<String, String, Long> {
    var name = "call-recording.m4a"
    var size = 0L
    val mime = ctx.contentResolver.getType(uri) ?: "audio/mp4"
    try {
      ctx.contentResolver.query(uri, null, null, null, null)?.use { c ->
        if (c.moveToFirst()) {
          val idxName = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
          val idxSize = c.getColumnIndex(OpenableColumns.SIZE)
          if (idxName >= 0) name = c.getString(idxName) ?: name
          if (idxSize >= 0) size = c.getLong(idxSize)
        }
      }
    } catch (_: Exception) {
    }
    return Triple(name, mime, size)
  }

  private fun copyCandidateToCache(ctx: Context, candidate: AudioCandidate): Map<String, Any> {
    val uri = Uri.parse(candidate.uriString)
    return copyUriToCache(ctx, uri, candidate.name, candidate.mimeType, candidate.size)
  }

  private fun copyUriToCache(
    ctx: Context,
    uri: Uri,
    originalName: String,
    mimeType: String,
    sizeHint: Long
  ): Map<String, Any> {
    val ext = originalName.substringAfterLast('.', "m4a").lowercase(Locale.US)
    val safeExt = if (ext.matches(Regex("[a-z0-9]{2,6}"))) ext else "m4a"
    val cacheFile = File(ctx.cacheDir, "leads_rec_${System.currentTimeMillis()}.$safeExt")

    val inputStream = if (uri.scheme == "file") {
      File(uri.path!!).inputStream()
    } else {
      ctx.contentResolver.openInputStream(uri)
        ?: throw IllegalStateException("Cannot open recording stream")
    }

    inputStream.use { input ->
      FileOutputStream(cacheFile).use { output ->
        input.copyTo(output)
      }
    }

    return mapOf(
      "uri" to Uri.fromFile(cacheFile).toString(),
      "name" to originalName,
      "mimeType" to mimeType,
      "size" to (if (cacheFile.length() > 0) cacheFile.length() else sizeHint).toDouble()
    )
  }

  private fun formatDuration(totalSeconds: Long): String {
    val mins = totalSeconds / 60
    val secs = totalSeconds % 60
    return String.format(Locale.US, "%02d:%02d", mins, secs)
  }

  private fun toIsoUtc(epochMs: Long): String {
    val sdf = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
    sdf.timeZone = TimeZone.getTimeZone("UTC")
    return sdf.format(Date(epochMs))
  }

  private fun mapCallType(typeCode: Int): String {
    return when (typeCode) {
      CallLog.Calls.OUTGOING_TYPE -> "OUTGOING"
      CallLog.Calls.INCOMING_TYPE -> "INCOMING"
      CallLog.Calls.MISSED_TYPE -> "MISSED"
      CallLog.Calls.REJECTED_TYPE -> "REJECTED"
      CallLog.Calls.VOICEMAIL_TYPE -> "VOICEMAIL"
      else -> "UNKNOWN"
    }
  }

  private fun readCallLogs(
    ctx: Context,
    limit: Int,
    targetPhone: String?,
    sinceMs: Long
  ): List<Map<String, Any?>> {
    val list = mutableListOf<Map<String, Any?>>()
    val targetTail = if (targetPhone != null) normalizeTail(targetPhone) else null

    val projection = arrayOf(
      CallLog.Calls._ID,
      CallLog.Calls.NUMBER,
      CallLog.Calls.TYPE,
      CallLog.Calls.DURATION,
      CallLog.Calls.DATE,
      CallLog.Calls.CACHED_NAME
    )

    val cursor = ctx.contentResolver.query(
      CallLog.Calls.CONTENT_URI,
      projection,
      null,
      null,
      "${CallLog.Calls.DATE} DESC"
    )

    cursor?.use { c ->
      val idxId = c.getColumnIndex(CallLog.Calls._ID)
      val idxNum = c.getColumnIndex(CallLog.Calls.NUMBER)
      val idxType = c.getColumnIndex(CallLog.Calls.TYPE)
      val idxDur = c.getColumnIndex(CallLog.Calls.DURATION)
      val idxDate = c.getColumnIndex(CallLog.Calls.DATE)
      val idxName = c.getColumnIndex(CallLog.Calls.CACHED_NAME)

      var scanned = 0
      while (c.moveToNext() && scanned < limit) {
        scanned++
        val id = if (idxId >= 0) c.getString(idxId) else ""
        val number = if (idxNum >= 0) c.getString(idxNum) ?: "" else ""
        val typeCode = if (idxType >= 0) c.getInt(idxType) else CallLog.Calls.OUTGOING_TYPE
        val durationSecs = if (idxDur >= 0) c.getLong(idxDur) else 0L
        val dateMs = if (idxDate >= 0) c.getLong(idxDate) else System.currentTimeMillis()
        val cachedName = if (idxName >= 0) c.getString(idxName) else null

        if (sinceMs > 0L && dateMs < (sinceMs - 5000L)) {
          continue
        }

        if (targetTail != null && targetTail.isNotEmpty()) {
          val rowTail = normalizeTail(number)
          if (rowTail != targetTail) {
            continue
          }
        }

        list.add(
          mapOf(
            "deviceCallId" to "${id}_${dateMs}",
            "phoneNumber" to number,
            "cachedName" to cachedName,
            "callType" to mapCallType(typeCode),
            "durationSeconds" to durationSecs.toInt(),
            "durationFormatted" to formatDuration(durationSecs),
            "timestampMs" to dateMs.toDouble(),
            "calledAtIso" to toIsoUtc(dateMs)
          )
        )
      }
    }

    return list
  }
}
