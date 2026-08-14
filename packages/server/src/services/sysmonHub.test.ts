import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SysmonHub } from "./sysmonHub.js";

function fakeSocket() {
  const messages: string[] = [];
  return {
    OPEN: 1,
    readyState: 1,
    send(data: string) {
      messages.push(data);
    },
    messages,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("SysmonHub", () => {
  it("sends an immediate snapshot to the first subscriber instead of waiting a full interval", () => {
    const hub = new SysmonHub(["/"], 2000);
    const socket = fakeSocket();
    hub.subscribe(socket);
    expect(socket.messages.length).toBe(1);
    expect(JSON.parse(socket.messages[0] as string).type).toBe("sysmon:stats");
  });

  it("ticks every subscriber on the same interval, not a separate one per socket", () => {
    const hub = new SysmonHub(["/"], 1000);
    const a = fakeSocket();
    const b = fakeSocket();
    hub.subscribe(a); // immediate sample -> 1 message each once b joins the fan-out
    hub.subscribe(b); // late joiner -> replays the cached snapshot immediately, no fresh sample

    expect(a.messages.length).toBe(1);
    expect(b.messages.length).toBe(1);

    vi.advanceTimersByTime(1000);
    expect(a.messages.length).toBe(2);
    expect(b.messages.length).toBe(2);
  });

  it("stops the timer once the last subscriber unsubscribes", () => {
    const hub = new SysmonHub(["/"], 500);
    const socket = fakeSocket();
    hub.subscribe(socket);
    hub.unsubscribe(socket);

    vi.advanceTimersByTime(5000);
    expect(socket.messages.length).toBe(1); // only the initial immediate one
  });

  it("restarts sampling for a fresh subscriber after everyone left and came back", () => {
    const hub = new SysmonHub(["/"], 500);
    const a = fakeSocket();
    hub.subscribe(a);
    hub.unsubscribe(a);

    const b = fakeSocket();
    hub.subscribe(b);
    expect(b.messages.length).toBe(1);

    vi.advanceTimersByTime(500);
    expect(b.messages.length).toBe(2);
  });

  it("dispose() stops the timer and clears subscribers", () => {
    const hub = new SysmonHub(["/"], 500);
    const socket = fakeSocket();
    hub.subscribe(socket);
    hub.dispose();

    vi.advanceTimersByTime(5000);
    expect(socket.messages.length).toBe(1);
  });

  it("never sends to a socket whose readyState isn't OPEN", () => {
    const hub = new SysmonHub(["/"], 500);
    const socket = fakeSocket();
    hub.subscribe(socket);
    socket.readyState = 3; // CLOSED

    vi.advanceTimersByTime(500);
    expect(socket.messages.length).toBe(1); // no new message while closed
  });
});
