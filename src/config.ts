export const APP = 'Unhinged'
export const MAX_SECONDS = 15, MIN_AGE = 18, MAX_REPLY = 200
type Conf = { url: string; key: string; contactName: string; contactEmail: string }
export const CONF: Conf = { url: '', key: '', contactName: '', contactEmail: '', ...(window as unknown as { UNHINGED?: Partial<Conf> }).UNHINGED }
