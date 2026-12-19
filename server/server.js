import express from "express";
import { WebSocketServer } from "ws";
import { setupUPnP, removeMapping, addMapping } from "./custom-upnp-setup.js";
import path from "node:path";
import { fileURLToPath } from "node:url";
import readline from "node:readline";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 8080;
const SERVER_NAME = "y's test server";

const app = express();

app.use(express.static(path.join(__dirname, "public")));

try {
    const upnpContext = await setupUPnP(SERVER_NAME, PORT);
    const { externalIP } = upnpContext;

    let mappingActive = true;


    // communication with the app
    const APP_MANAGED = process.env.UPNP_APP_MANAGED === "1";

    function sendToApp(message) {
        if (APP_MANAGED) console.log("@@app " + JSON.stringify(message));
    }

    // Each command returns an object (merged into the reply) or throws on failure.
    const commands = {
        status() {
            return {
                uptime: Math.round(process.uptime()),
                mappingActive,
            };
        },
        async "remove-mapping"() {
            await removeMapping(upnpContext);
            mappingActive = false;
            return { mappingActive };
        },

        async "add-mapping"() {
            await addMapping(upnpContext);
            mappingActive = true;
            return { mappingActive };
        },
    };

    if (APP_MANAGED) {
        const rl = readline.createInterface({ input: process.stdin });

        rl.on("line", async (line) => {
            let request;
            try {
                request = JSON.parse(line);
            } catch {
                return; // ignore anything that isn't JSON
            }

            const handler = commands[request.cmd];
            let result;
            if (!handler) {
                result = { ok: false, error: `Unknown command: ${request.cmd}` };
            } else {
                try {
                    result = { ok: true, ...(await handler(request)) };
                } catch (error) {
                    result = { ok: false, error: String(error?.message ?? error) };
                }
            }
            sendToApp({ type: "reply", id: request.id, ...result });
        });

        // stdin closes when the app goes away, so Node exits too.
        // This backs up the Job Object.
        rl.on("close", () => process.exit(0));
    }


    app.listen(PORT, () => {
        console.log("\nServer is running!");
        console.log(`Local: http://localhost:${PORT}`);
        console.log(`External: http://${externalIP}:${PORT}`);
        sendToApp({ type: "event", name: "ready", localUrl: "http://localhost:"+PORT });
    });

} catch (error) {
    console.error("Failed to set up UPnP:");
    console.error(error);
}
