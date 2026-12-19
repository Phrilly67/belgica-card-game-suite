// Chooses how a table is reached: the internet relay (sealed with SecureChannel) when configured,
// otherwise same-device tabs. Games and the table never see the difference.
import { RealtimeTransport, RelayStatus, relayConfig } from './realtime';
import { SecureChannel } from './secure';
import { BroadcastChannelTransport, Channel } from './transport';

export const onlineAvailable = (): boolean => !!relayConfig();

export interface Link { channel: Channel; relay: RealtimeTransport | null }

export function hostLinks(room: string): Link[] {
  const links: Link[] = [{ channel: new BroadcastChannelTransport(room), relay: null }];
  const cfg = relayConfig();
  if (cfg) { const relay = new RealtimeTransport(room, cfg); links.push({ channel: new SecureChannel(relay, true), relay }); }
  return links;
}

export function clientLink(room: string): Link {
  const cfg = relayConfig();
  if (!cfg) return { channel: new BroadcastChannelTransport(room), relay: null };
  const relay = new RealtimeTransport(room, cfg);
  return { channel: new SecureChannel(relay, false), relay };
}
export type { RelayStatus };
