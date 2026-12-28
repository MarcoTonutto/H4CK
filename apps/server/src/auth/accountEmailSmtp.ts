import { connect as netConnect, type Socket } from "node:net";
import { connect as tlsConnect, type TLSSocket } from "node:tls";

const SMTP_TIMEOUT_MS = 20_000;

export interface SmtpSettings {
  host: string;
  port: number;
  user: string;
  password: string;
  from: string;
  /** Honored only outside production, for local SMTP fixtures. */
  tlsInsecure?: boolean;
}

interface SmtpReply {
  code: number;
  text: string;
}

function mailboxAddress(value: string): string | null {
  const angled = value.match(/<([^>]+)>/);
  const address = (angled?.[1] ?? value).trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address) ? address : null;
}

function encodeHeader(value: string): string {
  if (/^[\x20-\x7e]*$/.test(value)) return value;
  return `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`;
}

function dotStuff(text: string): string {
  return text
    .replace(/\r?\n/g, "\r\n")
    .split("\r\n")
    .map((line) => (line.startsWith(".") ? `.${line}` : line))
    .join("\r\n");
}

class SmtpSession {
  private buffer = "";
  private pending:
    | {
        resolve: (reply: SmtpReply) => void;
        reject: (err: Error) => void;
      }
    | undefined;
  private closed = false;

  constructor(private socket: Socket | TLSSocket) {
    this.socket.setTimeout(SMTP_TIMEOUT_MS);
    this.socket.on("data", (chunk) => this.onData(chunk.toString("utf8")));
    this.socket.on("timeout", () => {
      this.fail(new Error("SMTP connection timed out."));
    });
    this.socket.on("error", (err) => {
      this.fail(err);
    });
    this.socket.on("close", () => {
      this.closed = true;
      this.fail(new Error("SMTP connection closed."));
    });
  }

  detach(): void {
    this.socket.removeAllListeners();
    this.pending = undefined;
    this.buffer = "";
  }

  replaceSocket(socket: Socket | TLSSocket): void {
    this.socket.removeAllListeners();
    this.socket = socket;
    this.buffer = "";
    this.socket.setTimeout(SMTP_TIMEOUT_MS);
    this.socket.on("data", (chunk) => this.onData(chunk.toString("utf8")));
    this.socket.on("timeout", () => {
      this.fail(new Error("SMTP connection timed out."));
    });
    this.socket.on("error", (err) => {
      this.fail(err);
    });
    this.socket.on("close", () => {
      this.closed = true;
      this.fail(new Error("SMTP connection closed."));
    });
  }

  async read(): Promise<SmtpReply> {
    const existing = this.takeReply();
    if (existing) return existing;
    return new Promise((resolve, reject) => {
      this.pending = { resolve, reject };
    });
  }

  async command(line: string, expected: number | number[]): Promise<SmtpReply> {
    this.socket.write(`${line}\r\n`);
    const reply = await this.read();
    const allowed = Array.isArray(expected) ? expected : [expected];
    if (!allowed.includes(reply.code)) {
      throw new Error(`SMTP command failed with status ${reply.code}.`);
    }
    return reply;
  }

  writeRaw(data: string): void {
    this.socket.write(data);
  }

  end(): void {
    this.socket.end();
  }

  private onData(chunk: string): void {
    this.buffer += chunk;
    const reply = this.takeReply();
    if (reply && this.pending) {
      const pending = this.pending;
      this.pending = undefined;
      pending.resolve(reply);
    }
  }

  private takeReply(): SmtpReply | null {
    const lines = this.buffer.split(/\r?\n/);
    if (lines.length < 2) return null;
    let consumed = 0;
    const collected: string[] = [];
    for (const line of lines.slice(0, -1)) {
      consumed += line.length + (this.buffer.includes("\r\n") ? 2 : 1);
      collected.push(line);
      if (/^\d{3} /.test(line)) {
        this.buffer = this.buffer.slice(consumed);
        const code = Number(line.slice(0, 3));
        return { code, text: collected.join("\n") };
      }
      if (!/^\d{3}-/.test(line)) {
        this.buffer = this.buffer.slice(consumed);
        throw new Error("SMTP server sent an invalid reply.");
      }
    }
    return null;
  }

  private fail(err: Error): void {
    if (this.pending) {
      const pending = this.pending;
      this.pending = undefined;
      pending.reject(err);
    }
    if (!this.closed) {
      this.socket.destroy();
    }
  }
}

function connectPlain(host: string, port: number): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = netConnect({ host, port });
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error("SMTP connection timed out."));
    }, SMTP_TIMEOUT_MS);
    socket.once("connect", () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.once("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

function connectTls(
  socket: Socket,
  host: string,
  insecure: boolean,
): Promise<TLSSocket> {
  return new Promise((resolve, reject) => {
    const secure = tlsConnect({
      socket,
      servername: /^\d{1,3}(\.\d{1,3}){3}$/.test(host) ? undefined : host,
      rejectUnauthorized: !insecure,
    });
    const timer = setTimeout(() => {
      secure.destroy();
      reject(new Error("SMTP TLS negotiation timed out."));
    }, SMTP_TIMEOUT_MS);
    secure.once("secureConnect", () => {
      clearTimeout(timer);
      resolve(secure);
    });
    secure.once("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

export async function sendSmtpEmail(
  smtp: SmtpSettings,
  email: { to: string; subject: string; text: string },
): Promise<void> {
  const fromAddress = mailboxAddress(smtp.from);
  const toAddress = mailboxAddress(email.to);
  if (!fromAddress || !toAddress) {
    throw new Error("SMTP addresses are invalid.");
  }

  const plain = await connectPlain(smtp.host, smtp.port);
  const session = new SmtpSession(plain);
  try {
    const greeting = await session.read();
    if (greeting.code !== 220) {
      throw new Error(`SMTP greeting failed with status ${greeting.code}.`);
    }
    await session.command("EHLO futureh4ck", 250);
    await session.command("STARTTLS", 220);
    session.detach();
    const secure = await connectTls(
      plain,
      smtp.host,
      smtp.tlsInsecure === true && process.env.NODE_ENV !== "production",
    );
    session.replaceSocket(secure);
    const ehlo = await session.command("EHLO futureh4ck", 250);
    if (!/AUTH[ =-][^\n]*LOGIN/i.test(ehlo.text)) {
      throw new Error("SMTP server does not offer AUTH LOGIN.");
    }
    await session.command("AUTH LOGIN", 334);
    await session.command(
      Buffer.from(smtp.user, "utf8").toString("base64"),
      334,
    );
    await session.command(
      Buffer.from(smtp.password, "utf8").toString("base64"),
      235,
    );
    await session.command(`MAIL FROM:<${fromAddress}>`, 250);
    await session.command(`RCPT TO:<${toAddress}>`, [250, 251]);
    await session.command("DATA", 354);
    const payload =
      [
        `From: ${smtp.from}`,
        `To: ${email.to}`,
        `Subject: ${encodeHeader(email.subject)}`,
        "MIME-Version: 1.0",
        "Content-Type: text/plain; charset=UTF-8",
        "Content-Transfer-Encoding: 8bit",
        "",
        dotStuff(email.text),
      ].join("\r\n") + "\r\n.\r\n";
    session.writeRaw(payload);
    const accepted = await session.read();
    if (accepted.code !== 250) {
      throw new Error(`SMTP delivery failed with status ${accepted.code}.`);
    }
    await session.command("QUIT", 221);
  } finally {
    session.end();
  }
}
