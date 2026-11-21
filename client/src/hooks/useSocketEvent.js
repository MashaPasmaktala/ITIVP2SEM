import { useEffect, useEffectEvent } from 'react';
import { socket } from '../socket';

// Подписка на событие Socket.IO внутри компонента: useSocketEvent('trip:seats', (data) => ...)
// Подписка снимается при размонтировании, а обработчик всегда «видит» свежие props/state.
export function useSocketEvent(event, handler) {
  const onEvent = useEffectEvent(handler);
  useEffect(() => {
    const listener = (...args) => onEvent(...args);
    socket.on(event, listener);
    return () => socket.off(event, listener);
  }, [event]);
}
