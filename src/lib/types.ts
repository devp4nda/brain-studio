export type VaultDomain = "core" | "projects" | "ideas" | "inbox";

export type ProjectStatus =
  | "idea"
  | "prototype"
  | "active"
  | "paused"
  | "archived";

export type IdeaStage = "seed" | "exploring" | "evergreen";

export interface NoteFrontmatter {
  id: string;
  title: string;
  type: string;
  status?: ProjectStatus | string;
  stage?: IdeaStage | string;
  stack: string[];
  repo?: string;
  tags: string[];
  updated?: string;
}

export interface GraphNode {
  id: string;
  path: string;
  domain: VaultDomain;
  title: string;
  status: string;
  tags: string[];
  linkCount: number;
}

export interface GraphEdge {
  source: string;
  target: string;
  kind: "wikilink" | "sharedTag";
  tag?: string;
}

export interface GraphIndex {
  version: number;
  domains: VaultDomain[];
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface SearchNote {
  id: string;
  path: string;
  domain: VaultDomain;
  title: string;
  type: string;
  status?: string;
  stage?: string;
  repo?: string;
  stack: string[];
  tags: string[];
  updated?: string;
  excerpt: string;
  headings: string[];
  links: string[];
  backlinks: string[];
}

export interface SearchIndex {
  version: number;
  notes: SearchNote[];
}

export interface VaultIndexPayload {
  headSha: string;
  graphIndex: GraphIndex;
  searchIndex: SearchIndex;
  mode: "github" | "local-preview";
  repoLabel: string;
}

export interface NoteRecord {
  path: string;
  sha: string;
  content: string;
  frontmatter: NoteFrontmatter;
  body: string;
  wikilinks: string[];
}

export interface ConflictErrorPayload {
  error: "conflict";
  message: string;
  remoteSha: string;
  remoteContent: string;
}

export interface SessionInfo {
  authenticated: boolean;
  mode: "github" | "local-preview" | "unconfigured";
  login?: string;
  repo: string;
}
