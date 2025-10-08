// src/utils/axiosInstance.js
import axios from "axios";

// Use import.meta.env for Vite
const instance = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL,
});

instance.interceptors.request.use(
  (config) => {
    if (config.headers && config.headers.Authorization) {
      return config;
    }

    try {
      const raw = localStorage.getItem("userInfo");
      const appToken = raw ? JSON.parse(raw)?.data?.token : null;
      if (appToken) {
        config.headers["Authorization"] = `Bearer ${appToken}`;
      }
    } catch {
      // ignore
    }

    return config;
  },
  (error) => Promise.reject(error),
);

export default instance;
