import React from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Linking, Platform } from "react-native";

import { apiFetch } from "./api";

type NotificationState =
  | "idle"
  | "unsupported"
  | "requesting-permission"
  | "registering"
  | "registered"
  | "denied"
  | "error";

interface NotificationStatus {
  state: NotificationState;
  message: string;
  token: string | null;
}

const PUSH_REGISTRATION_STORAGE_KEY = "captainhook.expoPushRegistration";

interface StoredPushRegistration {
  token: string;
}

function getNotificationsModule() {
  return require("expo-notifications");
}

function getDeviceModule() {
  return require("expo-device");
}

function getConstantsModule() {
  return require("expo-constants").default;
}

async function registerExpoSubscription(token: string) {
  const response = await apiFetch("/api/v1/notifications/subscriptions", {
    method: "POST",
    headers: {
      "content-type": "application/json",
    },
    body: JSON.stringify({
      client_id: `expo:${token}`,
      channel: "expo",
      device_token: token,
      device_platform: Platform.OS,
      user_agent: `${Platform.OS}/${String(Platform.Version)}`,
    }),
  });

  if (!response.ok) {
    throw new Error(`Failed to register Expo push token: ${response.status}`);
  }
}

function openNotificationUrl(url: string | undefined) {
  if (!url) {
    return;
  }

  void Linking.openURL(url);
}

async function readStoredPushRegistration() {
  const rawValue = await AsyncStorage.getItem(PUSH_REGISTRATION_STORAGE_KEY);
  if (!rawValue) {
    return null;
  }

  try {
    const parsedValue = JSON.parse(rawValue) as Partial<StoredPushRegistration>;
    if (typeof parsedValue.token !== "string" || parsedValue.token.length === 0) {
      await AsyncStorage.removeItem(PUSH_REGISTRATION_STORAGE_KEY);
      return null;
    }

    return {
      token: parsedValue.token,
    };
  } catch {
    await AsyncStorage.removeItem(PUSH_REGISTRATION_STORAGE_KEY);
    return null;
  }
}

async function storePushRegistration(token: string) {
  await AsyncStorage.setItem(
    PUSH_REGISTRATION_STORAGE_KEY,
    JSON.stringify({ token } satisfies StoredPushRegistration),
  );
}

async function clearStoredPushRegistration() {
  await AsyncStorage.removeItem(PUSH_REGISTRATION_STORAGE_KEY);
}

export function useExpoPushRegistration() {
  const [status, setStatus] = React.useState<NotificationStatus>({
    state: "idle",
    message: "Push notifications are not configured yet.",
    token: null,
  });

  const register = React.useCallback(async () => {
    if (Platform.OS === "web") {
      void clearStoredPushRegistration();
      setStatus({
        state: "unsupported",
        message: "Expo push notifications require a native build.",
        token: null,
      });
      return;
    }

    try {
      const Notifications = getNotificationsModule();
      const Device = getDeviceModule();
      const Constants = getConstantsModule();

      if (!Device.isDevice) {
        void clearStoredPushRegistration();
        setStatus({
          state: "unsupported",
          message: "Push registration requires a physical device.",
          token: null,
        });
        return;
      }

      setStatus({
        state: "requesting-permission",
        message: "Requesting notification permission...",
        token: null,
      });

      if (Platform.OS === "android") {
        await Notifications.setNotificationChannelAsync("captainhook-reminders", {
          name: "CaptainHook reminders",
          importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: "#14b8a6",
        });
      }

      const { status: existingStatus } = await Notifications.getPermissionsAsync();
      let finalStatus = existingStatus;
      if (existingStatus !== "granted") {
        const permissionResult = await Notifications.requestPermissionsAsync();
        finalStatus = permissionResult.status;
      }

      if (finalStatus !== "granted") {
        await clearStoredPushRegistration();
        setStatus({
          state: "denied",
          message: "Notification permission was denied.",
          token: null,
        });
        return;
      }

      const projectId =
        Constants?.expoConfig?.extra?.eas?.projectId ??
        Constants?.easConfig?.projectId;
      if (!projectId) {
        throw new Error("Expo projectId is missing. Set EXPO_EAS_PROJECT_ID for native builds.");
      }

      setStatus({
        state: "registering",
        message: "Registering this device for Expo push notifications...",
        token: null,
      });

      const token = (
        await Notifications.getExpoPushTokenAsync({
          projectId,
        })
      ).data;

      await registerExpoSubscription(token);
      await storePushRegistration(token);

      setStatus({
        state: "registered",
        message: "This device is registered for Expo push notifications.",
        token,
      });
    } catch (error) {
      await clearStoredPushRegistration();
      setStatus({
        state: "error",
        message:
          error instanceof Error
            ? error.message
            : "Failed to configure Expo notifications.",
        token: null,
      });
    }
  }, []);

  React.useEffect(() => {
    if (Platform.OS === "web") {
      setStatus({
        state: "unsupported",
        message: "Expo push notifications require a native build.",
        token: null,
      });
      return;
    }

    try {
      const Notifications = getNotificationsModule();

      Notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowBanner: true,
          shouldShowList: true,
          shouldPlaySound: true,
          shouldSetBadge: false,
        }),
      });

      const receivedSubscription =
        Notifications.addNotificationReceivedListener((notification: any) => {
          const title = notification?.request?.content?.title;
          setStatus((current) => ({
            ...current,
            message: title
              ? `Notification received: ${title}`
              : "Notification received while app is open.",
          }));
        });

      const responseSubscription =
        Notifications.addNotificationResponseReceivedListener((response: any) => {
          openNotificationUrl(response?.notification?.request?.content?.data?.url);
        });

      void (async () => {
        try {
          const storedRegistration = await readStoredPushRegistration();

          if (storedRegistration) {
            setStatus({
              state: "registered",
              message: "This device is already registered for Expo push notifications.",
              token: storedRegistration.token,
            });
            return;
          }

          await register();
        } catch (error) {
          await clearStoredPushRegistration();
          setStatus({
            state: "error",
            message:
              error instanceof Error
                ? error.message
                : "Failed to initialize Expo notifications.",
            token: null,
          });
        }
      })();

      return () => {
        receivedSubscription.remove();
        responseSubscription.remove();
      };
    } catch (error) {
      setStatus({
        state: "error",
        message:
          error instanceof Error
            ? error.message
            : "Failed to initialize Expo notifications.",
        token: null,
      });
    }
  }, [register]);

  return {
    status,
    retryRegistration: register,
  };
}
