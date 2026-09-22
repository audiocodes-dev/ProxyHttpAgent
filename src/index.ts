import * as https from 'https';
type HttpsAgent = https.Agent;
import * as http from 'http';
type HttpAgent = http.Agent;
import * as tls from 'tls';
import { HttpsProxyAgent } from 'https-proxy-agent';

type ConnectArgs = Parameters<HttpsProxyAgent<string>['connect']>;

export type IProxyOptions = tls.ConnectionOptions & {
    host: string,
    port: number,
    protocol: 'http:' | 'https:',
    proxyAuth?: string,
    headers?: Record<string, string | number>
};

export type IProxyHttpsOptions = IProxyOptions;

export type IAgentOptions = https.AgentOptions & tls.ConnectionOptions;

export type IOptions = IAgentOptions & {
    proxy: IProxyOptions | string,
    endServerProtocol?: 'http:' | 'https:'
};

/**
 * `HttpsProxyAgent` tunnels through the proxy with CONNECT and only upgrades
 * the socket to TLS when the end server is a secure endpoint, so a single
 * agent covers all four proxy / end server protocol combinations.
 *
 * Two things it does not do on its own:
 *
 * - it detects the end server protocol per request, which fails for requests
 *   that carry no protocol option (`ws` is one), so `endServerProtocol` is
 *   forced here instead.
 * - options given to the constructor configure the connection to the proxy
 *   only, while `tunnel` applied them to the end server as well. They are
 *   merged back into the end server TLS upgrade to keep that behaviour.
 */
class ProxyHttpAgent extends HttpsProxyAgent<string> {
    constructor(
        proxy: string,
        private readonly secureEndServer: boolean,
        private readonly endServerOptions: IAgentOptions,
        proxyHeaders?: Record<string, string | number>
    ) {
        super(proxy, { ...endServerOptions, headers: proxyHeaders });
    }

    override isSecureEndpoint(): boolean {
        return this.secureEndServer;
    }

    override connect(req: ConnectArgs[0], opts: ConnectArgs[1]) {
        return super.connect(req, { ...this.endServerOptions, ...opts });
    }
}

function toProxyUrl(proxy: IProxyOptions): string {
    const proxyUrl = new URL(`${proxy.protocol || 'http:'}//${proxy.host}:${proxy.port}`);
    if (proxy.proxyAuth) {
        const separator = proxy.proxyAuth.indexOf(':');
        proxyUrl.username = separator === -1 ? proxy.proxyAuth : proxy.proxyAuth.slice(0, separator);
        proxyUrl.password = separator === -1 ? '' : proxy.proxyAuth.slice(separator + 1);
    }
    return proxyUrl.href;
}

export function getProxyHttpAgent(options: IOptions): http.Agent | https.Agent  {
    if (!options.proxy) {
        throw new Error('Proxy not provided');
    }

    const { proxy, endServerProtocol = 'https:', ...agentOptions } = options;
    const isString = typeof proxy === 'string';

    const agent = new ProxyHttpAgent(
        isString ? proxy : toProxyUrl(proxy),
        endServerProtocol === 'https:',
        agentOptions,
        isString ? undefined : proxy.headers
    );

    if (process.env.NODE_ENV === 'test') {
        // @ts-ignore
        agent.test_endServerProtocol = endServerProtocol;
    }

    return agent;
}

export { HttpsAgent, HttpAgent };
