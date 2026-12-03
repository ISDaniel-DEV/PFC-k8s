package com.example.springboot_app.service;

import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Base64;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;

public final class PasswordHash {
    private static final SecureRandom RANDOM = new SecureRandom();

    private PasswordHash() {}

    public static String encode(String password) {
        byte[] salt = new byte[16];
        RANDOM.nextBytes(salt);
        // Keep this format and iteration count in sync with Node's account service.
        PBEKeySpec spec = new PBEKeySpec(password.toCharArray(), salt, 600_000, 256);
        try {
            byte[] key = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
            Base64.Encoder encoder = Base64.getUrlEncoder().withoutPadding();
            return "pbkdf2$" + encoder.encodeToString(salt) + "$" + encoder.encodeToString(key);
        } catch (GeneralSecurityException error) {
            throw new IllegalStateException("No se pudo proteger la contraseña", error);
        } finally {
            spec.clearPassword();
        }
    }
}
