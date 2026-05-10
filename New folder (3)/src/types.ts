export interface Channel {
  id: string;
  name: string;
  logo: string;
  category?: string;
  language?: string;
  group?: string;
  url?: string;
  kid?: string;
  key?: string;
  cookie?: string;
  _source?: string;
}

export interface StreamData {
  url: string;
  kid?: string;
  clearkey?: string;
  cookie?: string;
}
