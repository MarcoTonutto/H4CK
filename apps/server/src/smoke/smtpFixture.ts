import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TLSSocket } from "node:tls";

export interface SmtpFixtureMessage {
  from: string;
  to: string;
  data: string;
}

export interface SmtpFixture {
  port: number;
  messages: SmtpFixtureMessage[];
  close: () => Promise<void>;
}

function reply(socket: Socket, line: string): void {
  socket.write(`${line}\r\n`);
}

export async function startSmtpFixture(options: {
  user: string;
  password: string;
}): Promise<SmtpFixture> {
  const directory = await mkdtemp(join(tmpdir(), "h4ck-smtp-fixture-"));
  const keyPath = join(directory, "key.pem");
  const certPath = join(directory, "cert.pem");
  execFileSync("openssl", [
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-keyout",
    keyPath,
    "-out",
    certPath,
    "-days",
    "1",
    "-subj",
    "/CN=127.0.0.1",
  ]);
  const key = await readFile(keyPath);
  const cert = await readFile(certPath);
  const messages: SmtpFixtureMessage[] = [];

  const server = createServer((socket) => {
    let buffer = "";
    let active: Socket | TLSSocket = socket;
    let awaitingAuthUser = false;
    let awaitingAuthPassword = false;
    let collectingData = false;
    let data = "";
    let mailFrom = "";
    let rcptTo = "";
    let authenticated = false;

    const attach = (current: Socket | TLSSocket) => {
      current.on("data", (chunk) => {
        buffer += chunk.toString("utf8");
        if (collectingData) {
          data += buffer;
          buffer = "";
          const end = data.indexOf("\r\n.\r\n");
          if (end === -1) return;
          const payload = data.slice(0, end);
          collectingData = false;
          data = "";
          messages.push({ from: mailFrom, to: rcptTo, data: payload });
          reply(current, "250 queued");
          return;
        }
        while (true) {
          const index = buffer.indexOf("\r\n");
          if (index === -1) return;
          const line = buffer.slice(0, index);
          buffer = buffer.slice(index + 2);
          void handle(current, line);
        }
      });
    };

    const handle = (current: Socket | TLSSocket, line: string) => {
      if (awaitingAuthUser) {
        awaitingAuthUser = false;
        const user = Buffer.from(line, "base64").toString("utf8");
        if (user !== options.user) {
          reply(current, "535 auth failed");
          return;
        }
        awaitingAuthPassword = true;
        reply(current, "334 UGFzc3dvcmQ6");
        return;
      }
      if (awaitingAuthPassword) {
        awaitingAuthPassword = false;
        const password = Buffer.from(line, "base64").toString("utf8");
        authenticated = password === options.password;
        reply(current, authenticated ? "235 ok" : "535 auth failed");
        return;
      }
      const upper = line.toUpperCase();
      if (upper.startsWith("EHLO ") || upper.startsWith("HELO ")) {
        current.write("250-mock\r\n250-STARTTLS\r\n250 AUTH LOGIN\r\n");
        return;
      }
      if (upper === "STARTTLS") {
        reply(current, "220 ready");
        current.removeAllListeners("data");
        const secure = new TLSSocket(current, {
          isServer: true,
          key,
          cert,
        });
        active = secure;
        buffer = "";
        attach(secure);
        return;
      }
      if (upper === "AUTH LOGIN") {
        awaitingAuthUser = true;
        reply(current, "334 VXNlcm5hbWU6");
        return;
      }
      if (upper.startsWith("MAIL FROM:")) {
        if (!authenticated) {
          reply(current, "530 auth required");
          return;
        }
        mailFrom = line.slice(10).trim();
        reply(current, "250 ok");
        return;
      }
      if (upper.startsWith("RCPT TO:")) {
        rcptTo = line.slice(8).trim();
        reply(current, "250 ok");
        return;
      }
      if (upper === "DATA") {
        collectingData = true;
        data = "";
        reply(current, "354 go");
        return;
      }
      if (upper === "QUIT") {
        reply(current, "221 bye");
        current.end();
        return;
      }
      reply(current, "250 ok");
    };

    reply(socket, "220 mock smtp");
    attach(socket);
    socket.on("error", () => undefined);
    void active;
  });

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("SMTP fixture did not bind a port.");
  }

  return {
    port: address.port,
    messages,
    close: async () => {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
      await rm(directory, { recursive: true, force: true });
    },
  };
}
