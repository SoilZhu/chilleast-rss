export interface FeedItem {
  id: string;
  site: string;
  siteName: string;
  title: string;
  url: string;
  /** YYYY-MM-DD, Asia/Shanghai */
  date: string;
  /** epoch ms at 00:00 Asia/Shanghai */
  timestamp: number;
  attachment: boolean;
  firstSeen: string;
  updatedAt: string;
}

export interface SiteHealth {
  ok: boolean;
  error?: string;
  updatedAt: string;
  found: number;
  added: number;
}

export interface SiteIndex {
  slug: string;
  name: string;
  url: string;
  updatedAt: string;
  health: SiteHealth;
  items: FeedItem[];
}

export interface AllIndex {
  updatedAt: string;
  items: FeedItem[];
  health: Record<string, SiteHealth>;
}
