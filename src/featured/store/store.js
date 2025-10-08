// store.js

import { configureStore, combineReducers } from "@reduxjs/toolkit";
import {
  persistStore,
  persistReducer,
  FLUSH,
  REHYDRATE,
  PAUSE,
  PERSIST,
  PURGE,
  REGISTER,
} from "redux-persist";
import storage from "redux-persist/lib/storage";

import cartReducer from "../cart/cartSlice";
import audioPlayerReducer from "../song/playingSlice";
import authReducer from "../auth/authSlice";

// Combined reducers
const appReducer = combineReducers({
  cart: cartReducer,
  audioPlayer: audioPlayerReducer,
  auth: authReducer,
});

// Root reducer যা RESET_STORE action handle করবে
const rootReducer = (state, action) => {
  if (action.type === "RESET_STORE") {
    // Logout এর সময় সব state undefined করে দিবে
    state = undefined;
  }
  return appReducer(state, action);
};

const persistConfig = {
  key: "root",
  storage,
  whitelist: ["cart", "auth"],
};

const persistedReducer = persistReducer(persistConfig, rootReducer);

export const store = configureStore({
  reducer: persistedReducer,
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      serializableCheck: {
        ignoredActions: [FLUSH, REHYDRATE, PAUSE, PERSIST, PURGE, REGISTER],
      },
    }),
});

export const persistor = persistStore(store);

// Global access for logout function
if (typeof window !== "undefined") {
  window.__REDUX_STORE__ = store;
  window.__REDUX_PERSISTOR__ = persistor;
}
