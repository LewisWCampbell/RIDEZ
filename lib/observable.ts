export type Observable<T> = {
  subscribe: (cb: (value: T) => void) => () => void;
  emit: (value: T) => void;
  last: () => T | undefined;
};

export function createObservable<T>(): Observable<T> {
  const subscribers = new Set<(value: T) => void>();
  let latest: T | undefined;

  return {
    subscribe(cb) {
      subscribers.add(cb);
      return () => {
        subscribers.delete(cb);
      };
    },
    emit(value) {
      latest = value;
      for (const cb of subscribers) cb(value);
    },
    last() {
      return latest;
    },
  };
}
