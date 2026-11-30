export {};

export type UpdateState = {
  status: "idle" | "checking" | "available" | "downloading" | "ready" | "current" | "error";
  version?: string | null;
  percent?: number;
  error?: string | null;
};

declare global {
  interface Window {
    desktop?: {
      isElectron: boolean;
      update: {
        get: () => Promise<UpdateState>;
        check: () => Promise<UpdateState>;
        install: () => Promise<void>;
        onStatus: (cb: (state: UpdateState) => void) => () => void;
      };
    };
  }
}
