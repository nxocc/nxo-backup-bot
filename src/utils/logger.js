const time = () => new Date().toISOString().replace('T', ' ').slice(0, 19);

export const log = {
  info: (...args) => console.log(`${time()} | INFO  |`, ...args),
  warn: (...args) => console.warn(`${time()} | WARN  |`, ...args),
  error: (...args) => console.error(`${time()} | ERROR |`, ...args),
};
