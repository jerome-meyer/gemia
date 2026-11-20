package com.gemio.app.core.security

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

private val Context.gemioDataStore: DataStore<Preferences> by preferencesDataStore(name = "gemio_secure_prefs")

/**
 * Coffre-fort chiffré basé sur Android Keystore (AES-256-GCM) + DataStore.
 * Aucune clé API ni token OAuth n'est jamais stocké en clair sur le disque.
 */
class SecureVault(private val context: Context) {

    companion object {
        private const val KEYSTORE_PROVIDER = "AndroidKeyStore"
        private const val KEY_ALIAS = "gemio_master_aes_key_v1"
        private const val TRANSFORMATION = "AES/GCM/NoPadding"
        private const val GCM_TAG_LENGTH_BITS = 128
        private const val IV_LENGTH_BYTES = 12

        // Encrypted secret keys
        val KEY_TORBOX_API = stringPreferencesKey("enc_torbox_api")
        val KEY_TMDB_API = stringPreferencesKey("enc_tmdb_api")
        val KEY_C411_API = stringPreferencesKey("enc_c411_api")
        val KEY_TR4KER_API = stringPreferencesKey("enc_tr4ker_api")
        val KEY_TRAKT_CLIENT_ID = stringPreferencesKey("enc_trakt_client_id")
        val KEY_TRAKT_CLIENT_SECRET = stringPreferencesKey("enc_trakt_client_secret")
        val KEY_TRAKT_ACCESS_TOKEN = stringPreferencesKey("enc_trakt_access_token")
        val KEY_TRAKT_REFRESH_TOKEN = stringPreferencesKey("enc_trakt_refresh_token")

        // Plain non-sensitive preferences
        val KEY_C411_URL = stringPreferencesKey("c411_url")
        val KEY_TR4KER_URL = stringPreferencesKey("tr4ker_url")
        val KEY_C411_ENABLED = booleanPreferencesKey("c411_enabled")
        val KEY_TR4KER_ENABLED = booleanPreferencesKey("tr4ker_enabled")
        val KEY_PRIVATE_FALLBACK_ONLY = booleanPreferencesKey("private_fallback_only")
        val KEY_PRIVATE_CONFIRM_UNCACHED = booleanPreferencesKey("private_confirm_uncached")
        val KEY_TRAKT_EXPIRES_AT = longPreferencesKey("trakt_expires_at")
        val KEY_TRAKT_USERNAME = stringPreferencesKey("trakt_username")
        val KEY_PLAYER_MODE = stringPreferencesKey("player_mode")
        val KEY_EXTERNAL_PLAYER_PACKAGE = stringPreferencesKey("external_player_package")
        val KEY_AUTO_QUALITY_BY_NETWORK = booleanPreferencesKey("auto_quality_by_network")
        val KEY_REQUIRE_FR_OR_EN_SUB = booleanPreferencesKey("require_fr_or_en_sub")
        val KEY_MIN_RESOLUTION = intPreferencesKey("min_resolution")
        val KEY_PREFERRED_AUDIO = stringPreferencesKey("preferred_audio")
    }

    private val masterKey: SecretKey by lazy { getOrCreateKey() }

    private fun getOrCreateKey(): SecretKey {
        val keyStore = KeyStore.getInstance(KEYSTORE_PROVIDER).apply { load(null) }
        val existing = keyStore.getKey(KEY_ALIAS, null) as? SecretKey
        if (existing != null) return existing

        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE_PROVIDER)
        val spec = KeyGenParameterSpec.Builder(
            KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()
        generator.init(spec)
        return generator.generateKey()
    }

    fun encrypt(plainText: String): String {
        if (plainText.isEmpty()) return ""
        return runCatching {
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.ENCRYPT_MODE, masterKey)
            val iv = cipher.iv
            val cipherBytes = cipher.doFinal(plainText.toByteArray(Charsets.UTF_8))
            val combined = ByteArray(iv.size + cipherBytes.size)
            System.arraycopy(iv, 0, combined, 0, iv.size)
            System.arraycopy(cipherBytes, 0, combined, iv.size, cipherBytes.size)
            Base64.encodeToString(combined, Base64.NO_WRAP)
        }.getOrDefault("")
    }

    fun decrypt(encoded: String?): String {
        if (encoded.isNullOrBlank()) return ""
        return runCatching {
            val combined = Base64.decode(encoded, Base64.NO_WRAP)
            if (combined.size <= IV_LENGTH_BYTES) return ""
            val iv = combined.copyOfRange(0, IV_LENGTH_BYTES)
            val cipherBytes = combined.copyOfRange(IV_LENGTH_BYTES, combined.size)
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.DECRYPT_MODE, masterKey, GCMParameterSpec(GCM_TAG_LENGTH_BITS, iv))
            String(cipher.doFinal(cipherBytes), Charsets.UTF_8)
        }.getOrDefault("")
    }

    val preferencesFlow: Flow<Preferences> = context.gemioDataStore.data

    suspend fun putSecret(key: Preferences.Key<String>, value: String) {
        context.gemioDataStore.edit { prefs ->
            if (value.isBlank()) {
                prefs.remove(key)
            } else {
                prefs[key] = encrypt(value.trim())
            }
        }
    }

    suspend fun <T> putPlain(key: Preferences.Key<T>, value: T) {
        context.gemioDataStore.edit { prefs ->
            prefs[key] = value
        }
    }

    suspend fun remove(key: Preferences.Key<*>) {
        context.gemioDataStore.edit { prefs ->
            prefs.remove(key)
        }
    }

    fun getSecretFlow(key: Preferences.Key<String>): Flow<String> =
        preferencesFlow.map { prefs -> decrypt(prefs[key]) }
}
