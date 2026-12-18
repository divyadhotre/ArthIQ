import "@testing-library/react-native/extend-expect";
import mockSafeAreaContext from "react-native-safe-area-context/jest/mock";

jest.mock("react-native-safe-area-context", () => mockSafeAreaContext);

jest.mock("expo-secure-store", () => {
  const store = new Map<string, string>();
  return {
    getItemAsync: jest.fn(async (key: string) => store.get(key) ?? null),
    setItemAsync: jest.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    deleteItemAsync: jest.fn(async (key: string) => {
      store.delete(key);
    }),
    __resetMockStore: () => store.clear(),
  };
});

jest.mock("@react-native-async-storage/async-storage", () => {
  const store = new Map<string, string>();
  return {
    getItem: jest.fn(async (key: string) => store.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    removeItem: jest.fn(async (key: string) => {
      store.delete(key);
    }),
    clear: jest.fn(async () => {
      store.clear();
    }),
    __resetMockStore: () => store.clear(),
  };
});

jest.mock("@react-native-community/netinfo", () => {
  const listeners = new Set<(...args: unknown[]) => void>();
  let isOnline = true;
  return {
    __esModule: true,
    default: {
      fetch: jest.fn(async () => ({
        isConnected: isOnline,
        isInternetReachable: isOnline,
      })),
      addEventListener: jest.fn((cb: (...args: unknown[]) => void) => {
        listeners.add(cb);
        cb({ isConnected: isOnline, isInternetReachable: isOnline });
        return () => listeners.delete(cb);
      }),
      __setOnline: (online: boolean) => {
        isOnline = online;
        listeners.forEach((cb) => cb({ isConnected: online, isInternetReachable: online }));
      },
    },
  };
});

jest.mock("expo-document-picker", () => ({
  getDocumentAsync: jest.fn(async () => ({ canceled: true, assets: [] })),
}));

jest.mock("expo-image-picker", () => ({
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchImageLibraryAsync: jest.fn(async () => ({ canceled: true, assets: [] })),
}));
