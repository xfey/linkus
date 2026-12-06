/** Never use the machine's timezone for a Shanghai task. */
export const formatDate = (iso: string) => new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso)).replaceAll('/', '.');
export const formatStartTime = (iso: string) => new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
/** datetime-local is a Shanghai wall-clock input, independent of browser timezone. */
export const shanghaiInputToISO = (value: string) => new Date(`${value.length === 16 ? `${value}:00` : value}+08:00`).toISOString();
