import React, { useState, useEffect } from "react";
import Cookies from "js-cookie";

import {
  GoogleAuthProvider,
  signInWithPopup,
  getAuth,
  createUserWithEmailAndPassword,
} from "firebase/auth";
import instance from "@/utils/axiosInstance";
import { AuthContext } from "@/featured/auth/AuthContext";
import app from "@/firebase.config";

/* ------------ helpers ------------ */
const get = (o, p, d = undefined) => {
  try {
    return (
      p.reduce((a, k) => (a && a[k] !== undefined ? a[k] : undefined), o) ?? d
    );
  } catch {
    return d;
  }
};

const parseAuth = (raw) => {
  const userCandidates = [
    ["data", "data", "user"],
    ["data", "user"],
    ["user"],
    ["data"],
  ];
  const tokenCandidates = [
    ["data", "data", "token"],
    ["data", "data", "accessToken"],
    ["data", "token"],
    ["data", "accessToken"],
    ["token"],
    ["accessToken"],
    ["access_token"],
  ];
  let user, token;
  for (const p of userCandidates) {
    const u = get(raw, p);
    if (u && typeof u === "object" && (u.email || u.id || u.uid || u.name)) {
      user = u;
      break;
    }
  }
  if (!user) {
    const maybe = get(raw, ["data"]);
    if (
      maybe &&
      typeof maybe === "object" &&
      (maybe.email || maybe.id || maybe.uid || maybe.name)
    )
      user = maybe;
  }
  for (const p of tokenCandidates) {
    const t = get(raw, p);
    if (typeof t === "string" && t.length > 10) {
      token = t;
      break;
    }
  }
  return { user, token };
};

/* ------------ provider ------------ */
export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => {
    try {
      const userInfo = JSON.parse(localStorage.getItem("userInfo"));
      return userInfo?.data?.user || userInfo?.user || null;
    } catch {
      return null;
    }
  });

  const [token, setToken] = useState(() => {
    try {
      const userInfo = JSON.parse(localStorage.getItem("userInfo"));
      return userInfo?.data?.token || userInfo?.token || null;
    } catch {
      return null;
    }
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);

  const isLocalhost = ["localhost", "127.0.0.1"].includes(
    window.location.hostname,
  );

  // userInfo localStorage এ save করা
  useEffect(() => {
    if (user && token) {
      const userInfo = {
        data: {
          user: user,
          token: token,
        },
      };
      localStorage.setItem("userInfo", JSON.stringify(userInfo));
    } else {
      localStorage.removeItem("userInfo");
    }
  }, [user, token]);

  // Cookie management (optional - backup হিসেবে রাখা হয়েছে)
  useEffect(() => {
    if (token) {
      Cookies.set("token", token, {
        expires: 7,
        secure: !isLocalhost,
        sameSite: "strict",
        path: "/",
      });
    } else {
      Cookies.remove("token", { path: "/" });
      Cookies.remove("token");
    }
  }, [token, isLocalhost]);

  const auth = getAuth(app);
  auth.languageCode = "en";
  const provider = new GoogleAuthProvider();

  const finalize = ({ user: u, token: t }) => {
    if (u) setUser(u);
    if (t) setToken(t);
    return !!(u && t);
  };

  /* ------------ login ------------ */
  const login = async (email, password, rememberMe = false) => {
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const resp = await instance.post("/users/login", {
        email,
        password,
        rememberMe,
      });
      const parsed = parseAuth(resp.data);
      if (parsed.user && parsed.token) {
        finalize(parsed);
        return { success: true, message: "Login successful." };
      }
      return {
        success: false,
        message: "Login failed: Unexpected response format.",
      };
    } catch (e) {
      return {
        success: false,
        message:
          e?.response?.data?.message || "Login failed. Check credentials.",
      };
    } finally {
      setLoading(false);
    }
  };

  /* ------------ register (no auto-login) ------------ */
  const register = async (
    name,
    phoneNumber,
    email,
    password,
    confirmPassword,
    profileImage,
    autoLogin = false,
  ) => {
    setLoading(true);
    setError(null);
    setSuccess(null);

    if (password !== confirmPassword) {
      setLoading(false);
      return { success: false, message: "Passwords do not match." };
    }
    if (!/\S+@\S+\.\S+/.test(email)) {
      setLoading(false);
      return { success: false, message: "Please enter a valid email." };
    }

    let fbUser, idToken;
    try {
      // 1) Firebase signUp
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      fbUser = cred.user;
      idToken = await fbUser.getIdToken(true);

      // 2) Backend register
      const formData = new FormData();
      formData.append("name", name);
      formData.append("phoneNumber", phoneNumber);
      formData.append("email", email);
      formData.append("password", password);
      formData.append("role", "user");
      formData.append("uid", fbUser.uid);
      formData.append("idToken", idToken);
      if (profileImage) formData.append("profileImage", profileImage);

      const resp = await instance.post("/users/register", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      const parsed = parseAuth(resp.data);

      if (autoLogin && parsed.user && parsed.token) {
        finalize(parsed);
        return { success: true, message: "Registered & logged in." };
      }

      return {
        success: true,
        message: "Registration successful. Please login.",
        next: "go-login",
      };
    } catch (e) {
      if (e?.code === "auth/email-already-in-use") {
        return {
          success: false,
          message: "Email already in use. Please login.",
          next: "go-login",
        };
      }
      return {
        success: false,
        message:
          e?.response?.data?.message ||
          (e?.code ? `Firebase error: ${e.code}` : "Registration failed."),
      };
    } finally {
      setLoading(false);
    }
  };

  /* ------------ Google Sign-In ------------ */
  const googleSignIn = async () => {
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const result = await signInWithPopup(auth, provider);
      const fbUser = result.user;
      const idToken = await fbUser.getIdToken(true);

      const formData = new FormData();
      formData.append("email", fbUser.email || "");
      formData.append("uid", fbUser.uid);
      formData.append("idToken", idToken);
      formData.append("name", fbUser.displayName || "Google User");
      formData.append("role", "user");
      formData.append("profileImage", fbUser.photoURL || "");

      const resp = await instance.post("/users/register", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      const parsed = parseAuth(resp.data);
      if (parsed.user && parsed.token) {
        finalize(parsed);
        return { success: true, message: "Google sign-in successful!" };
      }

      return {
        success: false,
        message: "Google sign-in: unexpected response without token.",
      };
    } catch (e) {
      if (e?.code === "auth/popup-closed-by-user")
        return { success: false, message: "Google sign-in cancelled by user." };
      return {
        success: false,
        message:
          e?.response?.data?.message ||
          "Google sign-in failed. Please try again.",
      };
    } finally {
      setLoading(false);
    }
  };

  /* ------------ logout (সম্পূর্ণ cleanup) ------------ */
  const logout = async () => {
    try {
      setLoading(true);

      // 1. Clear Auth Context state
      setUser(null);
      setToken(null);

      // 2. Clear all localStorage items (আপনার axios এর জন্য userInfo সবচেয়ে গুরুত্বপূর্ণ)
      localStorage.removeItem("userInfo"); // ✅ এটা আপনার axios এর জন্য
      localStorage.removeItem("user");
      localStorage.removeItem("redirectAfterLogin");
      localStorage.removeItem("persist:root");
      localStorage.removeItem("persist:cart");
      localStorage.removeItem("persist:auth");

      // 3. Clear all cookies
      Cookies.remove("token", { path: "/" });
      Cookies.remove("token");

      // 4. Redux Persist purge করুন
      if (window.__REDUX_PERSISTOR__) {
        await window.__REDUX_PERSISTOR__.purge();
      }

      // 5. Redux Store reset করুন
      if (window.__REDUX_STORE__) {
        window.__REDUX_STORE__.dispatch({ type: "RESET_STORE" });
      }

      // 6. Firebase থেকেও logout করুন
      try {
        await auth.signOut();
      } catch (fbError) {
        console.warn("Firebase signout error:", fbError);
      }

      // 7. Page reload করে fresh state নিশ্চিত করুন
      setTimeout(() => {
        window.location.href = "/";
      }, 100);
    } catch (err) {
      console.error("Logout error:", err);
      // Error হলেও page reload করুন
      window.location.href = "/";
    } finally {
      setLoading(false);
    }
  };

  /* ------------ misc ------------ */
  const forgotPassword = async (email) => {
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const resp = await instance.post("/users/forgot-password", { email });
      return {
        success: true,
        message: resp?.data?.message || "Password reset link sent.",
      };
    } catch (e) {
      return {
        success: false,
        message: e?.response?.data?.message || "Failed to send reset link.",
      };
    } finally {
      setLoading(false);
    }
  };

  const updatePassword = async (userId, newPassword) => {
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const resp = await instance.put(`/users/${userId}`, {
        password: newPassword,
      });
      return {
        success: true,
        message: resp?.data?.message || "Password updated successfully.",
      };
    } catch (e) {
      return {
        success: false,
        message: e?.response?.data?.message || "Failed to update password.",
      };
    } finally {
      setLoading(false);
    }
  };

  const ctx = {
    user,
    token,
    loading,
    error,
    success,
    login,
    register,
    googleSignIn,
    logout,
    forgotPassword,
    updatePassword,
    setError,
    setSuccess,
  };

  return <AuthContext.Provider value={ctx}>{children}</AuthContext.Provider>;
};

export default AuthProvider;
