export type TicketSource = 'completion' | 'footprints' | 'profile' | 'mine' | 'chat';
const id = encodeURIComponent;
export const routes = {
  onboarding: '/onboarding', discover: '/discover', active: '/active', me: '/me', settings: '/me/settings',
  room: (roomId: string) => `/rooms/${id(roomId)}`,
  checkIn: (roomId: string) => `/rooms/${id(roomId)}/check-in`,
  settlement: (roomId: string) => `/tickets/${id(roomId)}/complete`,
  ticket: (roomId: string, source: TicketSource = 'mine') => `/tickets/${id(roomId)}?from=${source}`,
} as const;
/** No shared hero ID on list cards: the same room may appear in several surfaces. */
export const heroIds = {
  image: (roomId: string) => `ticket-image-${roomId}`,
  title: (roomId: string) => `ticket-title-${roomId}`,
  task: (roomId: string) => `room-task-${roomId}`,
};
