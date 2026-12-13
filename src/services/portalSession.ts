export type PortalRole = 'portal' | 'admin';

export interface PortalSessionInfo {
  token: string;
  userId: string;
  role: PortalRole;
}

let inMemoryPortalSession: PortalSessionInfo | null = null;

export function setPortalSession(session: PortalSessionInfo | null): void {
  inMemoryPortalSession = session;
}

export function getPortalSession(): PortalSessionInfo | null {
  return inMemoryPortalSession;
}

export async function getActiveBearerToken(): Promise<string | null> {
  if (inMemoryPortalSession?.token) {
    return inMemoryPortalSession.token;
  }
  return null;
}

export async function getAuthHeaders(
  extraHeaders: Record<string, string> = {}
): Promise<Record<string, string>> {
  const token = await getActiveBearerToken();
  if (!token) {
    return { ...extraHeaders };
  }
  return {
    ...extraHeaders,
    Authorization: `Bearer ${token}`,
  };
}
