import { describe, it, expect, beforeEach, afterEach } from 'bun:test';
import { eq } from 'drizzle-orm';
import { FaviconService, FAVICON_ALLOWED_TYPES, getFaviconKey } from '../favicon';
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import type { Variables, JWTUtils, CacheImpl } from "../../core/hono-types";
import { createMockDB, createMockEnv, cleanupTestDB } from '../../../tests/fixtures';
import type { Database } from 'bun:sqlite';
import { users } from '../../db/schema';

// Simple cache implementation for tests
class TestCacheImpl implements CacheImpl {
    private data = new Map<string, any>();
    
    async get(key: string): Promise<any | null> {
        return this.data.get(key) ?? null;
    }
    
    async set(key: string, value: any, _save?: boolean): Promise<void> {
        this.data.set(key, value);
    }
    
    async delete(key: string, _save?: boolean): Promise<void> {
        this.data.delete(key);
    }
    
    async deletePrefix(prefix: string): Promise<void> {
        for (const key of this.data.keys()) {
            if (key.startsWith(prefix)) {
                this.data.delete(key);
            }
        }
    }
    
    async getOrSet<T>(key: string, factory: () => Promise<T>): Promise<T> {
        const cached = await this.get(key);
        if (cached !== null) return cached;
        const value = await factory();
        await this.set(key, value);
        return value;
    }
    
    async getOrDefault<T>(key: string, defaultValue: T): Promise<T> {
        const cached = await this.get(key);
        return cached !== null ? cached : defaultValue;
    }
    
    async getBySuffix(_suffix: string): Promise<any[]> {
        return [];
    }
    
    async all(): Promise<Map<string, any>> {
        return new Map(this.data);
    }
    
    async save(): Promise<void> {}
    async clear(): Promise<void> {
        this.data.clear();
    }
}

describe('FaviconService', () => {
    let db: any;
    let sqlite: Database;
    let env: Env;
    let app: Hono<{ Bindings: Env; Variables: Variables }>;

    beforeEach(async () => {
        const mockDB = createMockDB();
        db = mockDB.db;
        sqlite = mockDB.sqlite;
        env = createMockEnv();

        app = new Hono<{ Bindings: Env; Variables: Variables }>();
        
        // Mock middleware to inject dependencies and handle auth
        app.use(createMiddleware<{ Bindings: Env; Variables: Variables }>(async (c, next) => {
            c.set('db', db);
            c.set('cache', new TestCacheImpl());
            c.set('serverConfig', new TestCacheImpl());
            c.set('clientConfig', new TestCacheImpl());
            
            const jwt = {
                sign: async (payload: any) => `mock_token_${payload.id}`,
                verify: async (token: string) => token.startsWith('mock_token_') ? { id: 1 } : null,
            } as JWTUtils;
            c.set('jwt', jwt);
            c.set('oauth2', undefined);
            c.set('env', env);
            
            // Parse Authorization header and set user info
            const authHeader = c.req.header('authorization');
            let uid: number | undefined = undefined;
            let admin = false;
            
            if (authHeader?.startsWith('Bearer ')) {
                const token = authHeader.substring(7);
                const profile = await jwt.verify(token);
                if (profile?.id) {
                    uid = profile.id;
                    // Look up user in database to check permission
                    const user = await db.query.users.findFirst({
                        where: eq(users.id, uid as number)
                    });
                    if (user) {
                        admin = user.permission === 1;
                    }
                }
            }
            
            c.set('uid', uid);
            c.set('admin', admin);
            
            await next();
        }));

        // Register service
        app.route('/', FaviconService());

        // Create test user
        await createTestUser();
    });

    afterEach(() => {
        cleanupTestDB(sqlite);
    });

    async function createTestUser() {
        sqlite.exec(`
            INSERT INTO users (id, username, openid, avatar, permission) 
            VALUES (1, 'admin', 'gh_admin', 'admin.png', 1)
        `);
    }

    describe('GET / - Get favicon', () => {
        it('should return favicon from S3', async () => {
            // Mock successful fetch for storage
            const originalFetch = globalThis.fetch;
            globalThis.fetch = (async (input: any) => {
                const url = typeof input === 'string' ? input : input.url;
                if (url.includes('favicon.webp')) {
                    return new Response('webp-data', { status: 200, headers: { 'Content-Type': 'image/webp' } });
                }
                return new Response(null, { status: 404 });
            }) as any;

            try {
                const res = await app.request('/', { method: 'GET' }, env);
                expect(res.status).toBe(200);
                expect(res.headers.get('content-type')).toBe('image/webp');
            } finally {
                globalThis.fetch = originalFetch;
            }
        });

        it('should generate favicon from site avatar when favicon is missing', async () => {
            const clientConfig = new TestCacheImpl();
            await clientConfig.set('site.avatar', 'https://example.com/avatar.png');

            app = new Hono<{ Bindings: Env; Variables: Variables }>();
            app.use(createMiddleware<{ Bindings: Env; Variables: Variables }>(async (c, next) => {
                c.set('db', db);
                c.set('cache', new TestCacheImpl());
                c.set('serverConfig', new TestCacheImpl());
                c.set('clientConfig', clientConfig);
                c.set('jwt', {
                    sign: async (payload: any) => `mock_token_${payload.id}`,
                    verify: async (token: string) => token.startsWith('mock_token_') ? { id: 1 } : null,
                } as JWTUtils);
                c.set('oauth2', undefined);
                c.set('env', env);
                c.set('uid', 1);
                c.set('admin', true);
                await next();
            }));
            app.route('/', FaviconService());

            const originalFetch = globalThis.fetch;
            globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
                const url = typeof input === 'string'
                    ? input
                    : input instanceof URL
                      ? input.toString()
                      : input.url;
                const method = init?.method ?? (input instanceof Request ? input.method : undefined);

                if (url === 'https://example.com/avatar.png') {
                    return new Response(new Uint8Array([1, 2, 3]), {
                        status: 200,
                        headers: { 'Content-Type': 'image/webp' },
                    });
                }

                if (url.endsWith('/images/originFavicon.svg')) {
                    return new Response('missing', { status: 404 });
                }

                if (url === 'https://test-bucket.test.r2.cloudflarestorage.com/images/favicon.webp' && method === 'PUT') {
                    return new Response(null, { status: 200 });
                }

                if (url.endsWith('/images/favicon.webp')) {
                    return new Response('missing', { status: 404 });
                }

                return (originalFetch as any)(input, init);
            }) as any;

            try {
                const res = await app.request('/', { method: 'GET' }, env);
                expect(res.status).toBe(200);
                expect(res.headers.get('content-type')).toBe('image/webp');
            } finally {
                globalThis.fetch = originalFetch;
            }
        });

        it('should serve SVG avatar directly as favicon when avatar is an SVG', async () => {
            const clientConfig = new TestCacheImpl();
            await clientConfig.set('site.avatar', 'https://example.com/logo.svg');

            app = new Hono<{ Bindings: Env; Variables: Variables }>();
            app.use(createMiddleware<{ Bindings: Env; Variables: Variables }>(async (c, next) => {
                c.set('db', db);
                c.set('cache', new TestCacheImpl());
                c.set('serverConfig', new TestCacheImpl());
                c.set('clientConfig', clientConfig);
                c.set('jwt', {
                    sign: async (payload: any) => `mock_token_${payload.id}`,
                    verify: async (token: string) => token.startsWith('mock_token_') ? { id: 1 } : null,
                } as JWTUtils);
                c.set('oauth2', undefined);
                c.set('env', env);
                c.set('uid', 1);
                c.set('admin', true);
                await next();
            }));
            app.route('/', FaviconService());

            const svgContent = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"></svg>';
            const originalFetch = globalThis.fetch;
            globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
                const url = typeof input === 'string'
                    ? input
                    : input instanceof URL
                      ? input.toString()
                      : input.url;

                if (url === 'https://example.com/logo.svg') {
                    return new Response(svgContent, {
                        status: 200,
                        headers: { 'Content-Type': 'image/svg+xml' },
                    });
                }

                const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
                if (url.endsWith('/images/favicon.svg') && method === 'PUT') {
                    return new Response(null, { status: 200 });
                }

                if (url.endsWith('/images/favicon.svg')) {
                    return new Response('missing', { status: 404 });
                }

                if (url.endsWith('/images/favicon.webp')) {
                    return new Response('missing', { status: 404 });
                }

                return originalFetch(input, init);
            };

            try {
                const res = await app.request('/', { method: 'GET' }, env);
                expect(res.status).toBe(200);
                expect(res.headers.get('content-type')).toBe('image/svg+xml');
                expect(await res.text()).toBe(svgContent);
            } finally {
                globalThis.fetch = originalFetch;
            }
        });

        it('should serve cached SVG favicon without refetching the avatar', async () => {
            const clientConfig = new TestCacheImpl();
            await clientConfig.set('site.avatar', 'https://example.com/logo.svg');

            app = new Hono<{ Bindings: Env; Variables: Variables }>();
            app.use(createMiddleware<{ Bindings: Env; Variables: Variables }>(async (c, next) => {
                c.set('db', db);
                c.set('cache', new TestCacheImpl());
                c.set('serverConfig', new TestCacheImpl());
                c.set('clientConfig', clientConfig);
                c.set('jwt', {
                    sign: async (payload: any) => `mock_token_${payload.id}`,
                    verify: async (token: string) => token.startsWith('mock_token_') ? { id: 1 } : null,
                } as JWTUtils);
                c.set('oauth2', undefined);
                c.set('env', env);
                c.set('uid', 1);
                c.set('admin', true);
                await next();
            }));
            app.route('/', FaviconService());

            const cachedSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">cached</svg>';
            const originalFetch = globalThis.fetch;
            globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
                const url = typeof input === 'string'
                    ? input
                    : input instanceof URL
                      ? input.toString()
                      : input.url;

                if (url === 'https://example.com/logo.svg') {
                    return new Response('avatar should not be fetched when cache exists', { status: 500 });
                }

                if (url.endsWith('/images/favicon.svg')) {
                    return new Response(cachedSvg, {
                        status: 200,
                        headers: { 'Content-Type': 'image/svg+xml' },
                    });
                }

                if (url.endsWith('/images/favicon.webp')) {
                    return new Response('missing', { status: 404 });
                }

                return originalFetch(input, init);
            };

            try {
                const res = await app.request('/', { method: 'GET' }, env);
                expect(res.status).toBe(200);
                expect(res.headers.get('content-type')).toBe('image/svg+xml');
                expect(await res.text()).toBe(cachedSvg);
            } finally {
                globalThis.fetch = originalFetch;
            }
        });

        it('should return favicon through R2 API when S3_ACCESS_HOST is missing', async () => {
            const r2Env = createMockEnv({
                S3_ACCESS_HOST: '' as any,
                S3_ENDPOINT: '' as any,
                S3_BUCKET: '' as any,
                S3_ACCESS_KEY_ID: '',
                S3_SECRET_ACCESS_KEY: '',
                R2_BUCKET: {
                    get: async (key: string) => {
                        if (key !== 'images/favicon.webp') {
                            return null;
                        }

                        return {
                            key,
                            size: 4,
                            etag: 'etag',
                            httpEtag: 'etag',
                            uploaded: new Date('2025-01-01T00:00:00Z'),
                            storageClass: 'Standard',
                            checksums: {} as R2Checksums,
                            httpMetadata: { contentType: 'image/webp' },
                            writeHttpMetadata(headers: Headers) {
                                headers.set('Content-Type', 'image/webp');
                            },
                            body: new Blob(['test']).stream(),
                            bodyUsed: false,
                            arrayBuffer: async () => new TextEncoder().encode('test').buffer,
                            text: async () => 'test',
                            json: async () => ({ value: 'test' }),
                            blob: async () => new Blob(['test']),
                            bytes: async () => new Uint8Array(new TextEncoder().encode('test')),
                        } as unknown as R2ObjectBody;
                    },
                } as R2Bucket,
            });

            const r2App = new Hono<{ Bindings: Env; Variables: Variables }>();
            r2App.use(createMiddleware<{ Bindings: Env; Variables: Variables }>(async (c, next) => {
                c.set('db', db);
                c.set('cache', new TestCacheImpl());
                c.set('serverConfig', new TestCacheImpl());
                c.set('clientConfig', new TestCacheImpl());
                c.set('jwt', {
                    sign: async (payload: any) => `mock_token_${payload.id}`,
                    verify: async (token: string) => token.startsWith('mock_token_') ? { id: 1 } : null,
                } as JWTUtils);
                c.set('oauth2', undefined);
                c.set('env', r2Env);
                c.set('uid', 1);
                c.set('admin', true);
                await next();
            }));
            r2App.route('/', FaviconService());

            const res = await r2App.request('/', { method: 'GET' }, r2Env);

            expect(res.status).toBe(200);
            expect(res.headers.get('content-type')).toBe('image/webp');
            expect(await res.text()).toBe('test');
        });

        it('should return SVG favicon when available', async () => {
            const svgEnv = createMockEnv({
                R2_BUCKET: {
                    get: async (key: string) => {
                        if (key !== 'images/originFavicon.svg') {
                            return null;
                        }

                        return {
                            key,
                            size: 4,
                            etag: 'etag',
                            httpEtag: 'etag',
                            uploaded: new Date('2025-01-01T00:00:00Z'),
                            storageClass: 'Standard',
                            checksums: {} as R2Checksums,
                            httpMetadata: { contentType: 'image/svg+xml' },
                            writeHttpMetadata(headers: Headers) {
                                headers.set('Content-Type', 'image/svg+xml');
                            },
                            body: new Blob(['<svg></svg>']).stream(),
                            bodyUsed: false,
                            arrayBuffer: async () => new TextEncoder().encode('<svg></svg>').buffer,
                        } as unknown as R2ObjectBody;
                    },
                } as R2Bucket,
            });

            const svgApp = new Hono<{ Bindings: Env; Variables: Variables }>();
            svgApp.use(createMiddleware<{ Bindings: Env; Variables: Variables }>(async (c, next) => {
                c.set('db', db);
                c.set('cache', new TestCacheImpl());
                c.set('serverConfig', new TestCacheImpl());
                c.set('clientConfig', new TestCacheImpl());
                c.set('jwt', {
                    sign: async (payload: any) => `mock_token_${payload.id}`,
                    verify: async (token: string) => token.startsWith('mock_token_') ? { id: 1 } : null,
                } as JWTUtils);
                c.set('env', svgEnv);
                c.set('uid', 1);
                c.set('admin', true);
                await next();
            }));
            svgApp.route('/', FaviconService());

            const res = await svgApp.request('/', { method: 'GET' }, svgEnv);

            expect(res.status).toBe(200);
            expect(res.headers.get('content-type')).toBe('image/svg+xml');
            expect(await res.text()).toBe('<svg></svg>');
        });
    });

    describe('GET /original - Get original favicon', () => {
        it('should return original favicon from S3', async () => {
            const originalFetch = globalThis.fetch;
            globalThis.fetch = (async (input: any) => {
                const url = typeof input === 'string' ? input : input.url;
                if (url.includes('originFavicon.png')) {
                    return new Response('png-data', { status: 200, headers: { 'Content-Type': 'image/png' } });
                }
                return new Response(null, { status: 404 });
            }) as any;

            try {
                const res = await app.request('/original', { method: 'GET' }, env);
                expect(res.status).toBe(200);
                expect(res.headers.get('content-type')).toBe('image/png');
            } finally {
                globalThis.fetch = originalFetch;
            }
        });
    });

    describe('POST / - Upload favicon', () => {
        it('should require admin permission', async () => {
            const file = new File(['test'], 'favicon.png', { type: 'image/png' });
            const formData = new FormData();
            formData.append('file', file);

            const res = await app.request('/', {
                method: 'POST',
                body: formData,
            }, env);

            // Should be rejected (400 validation or 401/403 auth)
            expect(res.status).toBeGreaterThanOrEqual(400);
        });

        it('should reject files over 10MB', async () => {
            const largeContent = new Uint8Array(10 * 1024 * 1024 + 1);
            const file = new File([largeContent], 'favicon.png', { type: 'image/png' });
            const formData = new FormData();
            formData.append('file', file);

            const res = await app.request('/', {
                method: 'POST',
                headers: { 'Authorization': 'Bearer mock_token_1' },
                body: formData,
            }, env);

            expect(res.status).toBe(400);
        });

        it('should reject disallowed file types', async () => {
            const file = new File(['test'], 'favicon.txt', { type: 'text/plain' });
            const formData = new FormData();
            formData.append('file', file);

            const res = await app.request('/', {
                method: 'POST',
                headers: { 'Authorization': 'Bearer mock_token_1' },
                body: formData,
            }, env);

            expect(res.status).toBe(400);
        });

        it('should accept allowed image types', async () => {
            const file = new File(['test'], 'favicon.png', { type: 'image/png' });
            const formData = new FormData();
            formData.append('file', file);

            const res = await app.request('/', {
                method: 'POST',
                headers: { 'Authorization': 'Bearer mock_token_1' },
                body: formData,
            }, env);

            // Should not be 403 - permission check passes
            // Will fail due to S3 not available
            expect(res.status).not.toBe(403);
        });
    });

    describe('FAVICON_ALLOWED_TYPES', () => {
        it('should contain allowed image types', () => {
            expect(FAVICON_ALLOWED_TYPES['image/jpeg']).toBe('.jpg');
            expect(FAVICON_ALLOWED_TYPES['image/png']).toBe('.png');
            expect(FAVICON_ALLOWED_TYPES['image/gif']).toBe('.gif');
            expect(FAVICON_ALLOWED_TYPES['image/webp']).toBe('.webp');
            expect(FAVICON_ALLOWED_TYPES['image/svg+xml']).toBe('.svg');
        });

        it('should have correct number of allowed types', () => {
            expect(Object.keys(FAVICON_ALLOWED_TYPES).length).toBe(5);
        });
    });

    describe('getFaviconKey', () => {
        it('should return favicon path with S3 folder', () => {
            const env = createMockEnv();
            const key = getFaviconKey(env);
            expect(key).toBe('images/favicon.webp');
        });

        it('should handle empty S3_FOLDER', () => {
            const env = createMockEnv({
                S3_FOLDER: '' as any,
            });
            const key = getFaviconKey(env);
            expect(key).toBe('favicon.webp');
        });
    });
});

type StoredR2Object = { bytes: Uint8Array; contentType: string };

function createInMemoryR2(initial: Array<[string, Uint8Array, string]> = []) {
    const store = new Map<string, StoredR2Object>();
    for (const [key, bytes, contentType] of initial) {
        store.set(key, { bytes: new Uint8Array(bytes), contentType });
    }

    async function toBytes(value: any): Promise<Uint8Array> {
        if (value instanceof Uint8Array) return new Uint8Array(value);
        if (value instanceof ArrayBuffer) return new Uint8Array(value.slice(0));
        if (value instanceof Blob) return new Uint8Array(await value.arrayBuffer());
        return new Uint8Array(await new Response(value).arrayBuffer());
    }

    const bucket = {
        get: async (key: string) => {
            const stored = store.get(key);
            if (!stored) return null;
            return {
                key,
                size: stored.bytes.byteLength,
                etag: "etag",
                httpEtag: "etag",
                uploaded: new Date("2025-01-01T00:00:00Z"),
                storageClass: "Standard",
                checksums: {} as R2Checksums,
                httpMetadata: { contentType: stored.contentType },
                writeHttpMetadata(headers: Headers) {
                    headers.set("Content-Type", stored.contentType);
                },
                body: new Blob([stored.bytes as BlobPart]).stream(),
                bodyUsed: false,
                arrayBuffer: async () => stored.bytes.slice().buffer,
                text: async () => new TextDecoder().decode(stored.bytes),
                json: async () => JSON.parse(new TextDecoder().decode(stored.bytes)),
                blob: async () => new Blob([stored.bytes as BlobPart]),
                bytes: async () => stored.bytes,
            } as unknown as R2ObjectBody;
        },
        put: async (key: string, value: any, options?: { httpMetadata?: { contentType?: string } }) => {
            store.set(key, {
                bytes: await toBytes(value),
                contentType: options?.httpMetadata?.contentType || "application/octet-stream",
            });
            return {} as R2Object;
        },
        delete: async (key: string) => {
            store.delete(key);
        },
        head: async (key: string) => {
            const stored = store.get(key);
            if (!stored) return null;
            return { key, size: stored.bytes.byteLength, httpMetadata: { contentType: stored.contentType } } as unknown as R2Object;
        },
    } as unknown as R2Bucket;

    return { bucket, store };
}

describe("FaviconService upload cleanup", () => {
    let db: any;
    let sqlite: Database;
    let env: Env;

    function createFaviconApp(getEnv: () => Env) {
        const faviconApp = new Hono<{ Bindings: Env; Variables: Variables }>();
        faviconApp.use(createMiddleware<{ Bindings: Env; Variables: Variables }>(async (c, next) => {
            c.set("db", db);
            c.set("cache", new TestCacheImpl());
            c.set("serverConfig", new TestCacheImpl());
            c.set("clientConfig", new TestCacheImpl());
            c.set("jwt", {
                sign: async (payload: any) => `mock_token_${payload.id}`,
                verify: async (token: string) => token.startsWith("mock_token_") ? { id: 1 } : null,
            } as JWTUtils);
            c.set("oauth2", undefined);
            c.set("env", getEnv());
            c.set("uid", 1);
            c.set("admin", true);
            await next();
        }));
        faviconApp.route("/", FaviconService());
        return faviconApp;
    }

    beforeEach(async () => {
        const mockDB = createMockDB();
        db = mockDB.db;
        sqlite = mockDB.sqlite;
        env = createMockEnv();
        sqlite.exec(`
            INSERT INTO users (id, username, openid, avatar, permission)
            VALUES (1, 'admin', 'gh_admin', 'admin.png', 1)
        `);
    });

    afterEach(() => {
        cleanupTestDB(sqlite);
    });

    it("deletes stale SVG and origin variants when uploading a raster favicon", async () => {
        const { bucket, store } = createInMemoryR2([
            ["images/originFavicon.svg", new TextEncoder().encode("<svg>old</svg>"), "image/svg+xml"],
            ["images/originFavicon.jpg", new Uint8Array([1]), "image/jpeg"],
            ["images/favicon.svg", new TextEncoder().encode("<svg>generated</svg>"), "image/svg+xml"],
        ]);
        env = createMockEnv({ R2_BUCKET: bucket, S3_ACCESS_HOST: "https://cdn.example.com" as any });
        const faviconApp = createFaviconApp(() => env);

        const originalFetch = globalThis.fetch;
        globalThis.fetch = (async (input: any) => {
            const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
            if (url === "https://cdn.example.com/images/originFavicon.png") {
                return new Response(new Uint8Array([7, 7]), {
                    status: 200,
                    headers: { "Content-Type": "image/webp" },
                });
            }
            return new Response(null, { status: 404 });
        }) as any;

        try {
            const formData = new FormData();
            formData.append("file", new File([new Uint8Array([1, 2]) as BlobPart], "favicon.png", { type: "image/png" }));
            const upload = await faviconApp.request("/", {
                method: "POST",
                headers: { Authorization: "Bearer mock_token_1" },
                body: formData,
            }, env);

            expect(upload.status).toBe(200);
            expect(store.has("images/originFavicon.svg")).toBe(false);
            expect(store.has("images/originFavicon.jpg")).toBe(false);
            expect(store.has("images/favicon.svg")).toBe(false);
            expect(store.has("images/originFavicon.png")).toBe(true);
            expect(store.get("images/favicon.webp")?.bytes).toEqual(new Uint8Array([7, 7]));

            const favicon = await faviconApp.request("/", { method: "GET" }, env);
            expect(favicon.status).toBe(200);
            expect(favicon.headers.get("content-type")).toBe("image/webp");
            expect(new Uint8Array(await favicon.arrayBuffer())).toEqual(new Uint8Array([7, 7]));

            const original = await faviconApp.request("/original", { method: "GET" }, env);
            expect(original.status).toBe(200);
            expect(original.headers.get("content-type")).toBe("image/png");
        } finally {
            globalThis.fetch = originalFetch;
        }
    });

    it("deletes stale raster variants when uploading an SVG favicon", async () => {
        const { bucket, store } = createInMemoryR2([
            ["images/originFavicon.png", new Uint8Array([1, 2, 3]), "image/png"],
            ["images/favicon.webp", new Uint8Array([4, 5]), "image/webp"],
            ["images/favicon.svg", new TextEncoder().encode("<svg>generated</svg>"), "image/svg+xml"],
        ]);
        env = createMockEnv({ R2_BUCKET: bucket });
        const faviconApp = createFaviconApp(() => env);

        const svgBytes = new TextEncoder().encode("<svg>new</svg>");
        const formData = new FormData();
        formData.append("file", new File([svgBytes as BlobPart], "favicon.svg", { type: "image/svg+xml" }));
        const upload = await faviconApp.request("/", {
            method: "POST",
            headers: { Authorization: "Bearer mock_token_1" },
            body: formData,
        }, env);

        expect(upload.status).toBe(200);
        expect(store.has("images/originFavicon.png")).toBe(false);
        expect(store.has("images/favicon.webp")).toBe(false);
        expect(store.has("images/favicon.svg")).toBe(false);
        expect(store.has("images/originFavicon.svg")).toBe(true);

        const favicon = await faviconApp.request("/", { method: "GET" }, env);
        expect(favicon.status).toBe(200);
        expect(favicon.headers.get("content-type")).toBe("image/svg+xml");
        expect(await favicon.text()).toBe("<svg>new</svg>");

        const original = await faviconApp.request("/original", { method: "GET" }, env);
        expect(original.status).toBe(200);
        expect(original.headers.get("content-type")).toBe("image/svg+xml");
        expect(await original.text()).toBe("<svg>new</svg>");
    });
});
