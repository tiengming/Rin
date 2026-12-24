import type { QueueTask } from "./queue";

declare global {
  interface Env {
    TASK_QUEUE?: Queue<QueueTask>;
    R2_BUCKET?: R2Bucket;
    GOOGLE_VERIFICATION?: string;
    MICROSOFT_VERIFICATION?: string;
    GOOGLE_ANALYTICS_ID?: string;
    MICROSOFT_CLARITY_ID?: string;
    /** 站点公开访问地址（可选）。未设置时 sitemap/robots 回退到请求来源 origin */
    FRONTEND_URL?: string;
  }
}

export {};
