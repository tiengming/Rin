import "katex/dist/katex.min.css";
import { Children, cloneElement, isValidElement, useCallback, useEffect, useMemo, useRef, useState, Suspense, lazy } from "react";
import ReactMarkdown from "react-markdown";
import gfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import rehypeRaw from "rehype-raw";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { vscDarkPlus, base16AteliersulphurpoolLight } from "react-syntax-highlighter/dist/esm/styles/prism";
import remarkBreaks from "remark-breaks";
import { useColorMode } from "../utils/darkModeUtils";
import remarkMermaid from "../remark/remarkMermaid";
import { remarkAlert } from "remark-github-blockquote-alert";
import { parseImageUrlMetadata } from "../utils/image-upload";
import { shouldRenderMarkdownImageAsBlock } from "../utils/markdown-image";
import { useImageLoadState } from "../utils/use-image-load-state";
import { drawBlurhashToCanvas } from "../utils/blurhash";
import "yet-another-react-lightbox/styles.css";
import "yet-another-react-lightbox/plugins/thumbnails.css";
import "yet-another-react-lightbox/plugins/captions.css";
import "yet-another-react-lightbox/plugins/counter.css";

const Lightbox = lazy(() => import("yet-another-react-lightbox"));

interface SlideImage {
  src: string;
  title?: string;
  description?: string;
}

type Plugin = any;

function countNewlinesBeforeNode(content: string, offset: number): number {
  let count = 0;
  for (let i = offset - 1; i >= 0; i--) {
    if (content[i] === "\n") {
      count++;
    } else if (content[i] !== " " && content[i] !== "\t" && content[i] !== "\r") {
      break;
    }
  }
  return count;
}

function MarkdownImage({
  src,
  alt,
  show,
  rounded,
  scale,
  compact,
  className,
}: {
  src?: string;
  alt?: string;
  show: (src: string) => void;
  rounded: boolean;
  scale: string;
  compact?: boolean;
  className?: string;
}) {
  const shouldCrop = compact && !rounded;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { src: cleanSrc, blurhash, width, height } = parseImageUrlMetadata(src);
  const { failed, imageRef, loaded, onError, onLoad } = useImageLoadState(cleanSrc);
  const roundedClass = rounded ? "rounded-xl" : "";
  const aspectRatio = shouldCrop ? "16 / 9" : width && height ? `${width} / ${height}` : "auto";

  useEffect(() => {
    if (!blurhash || !canvasRef.current) {
      return;
    }
    try {
      drawBlurhashToCanvas(canvasRef.current, blurhash);
    } catch (error) {
      console.error("Failed to render blurhash", error);
    }
  }, [blurhash]);

  return (
    <div
      className={`relative inline-block max-w-full overflow-hidden transition-all hover:scale-[1.02] active:scale-[0.98] cursor-zoom-in ${roundedClass}`}
      style={{
        width: `calc(${scale} * 100%)`,
        borderRadius: rounded ? "1.5rem" : "0",
        boxShadow: rounded ? "0 20px 40px -10px rgba(0,0,0,0.1)" : "none",
        aspectRatio,
      }}
      onClick={() => {
        const target = imageRef.current?.src || cleanSrc;
        if (target) show(target);
      }}
    >
      {blurhash && !loaded ? (
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className={`absolute inset-0 h-full w-full scale-110 blur-sm ${roundedClass}`}
        />
      ) : null}
      {failed && !blurhash ? (
        <span
          aria-label={alt || undefined}
          role={alt ? "img" : undefined}
          className={`${rounded ? "flex min-h-32 min-w-48" : "inline-flex h-8 w-8"} items-center justify-center bg-neutral-100 text-neutral-400 dark:bg-neutral-800 dark:text-neutral-500 ${roundedClass}`}
        >
          <i className="ri-image-line" aria-hidden="true" />
        </span>
      ) : null}
      <img
        ref={imageRef}
        src={cleanSrc}
        alt={alt}
        width={width}
        height={height}
        onLoad={onLoad}
        onError={onError}
        className={`toc-content mx-auto max-w-full h-auto cursor-zoom-in transition-opacity ${roundedClass} ${className || ""} ${
          shouldCrop ? "h-full object-cover object-top" : ""
        } ${failed ? "hidden" : blurhash && !loaded ? "opacity-0" : "opacity-100"}`}
      />
      {shouldCrop && (
        <span className="absolute bottom-2 right-2 bg-black/40 text-white text-[10px] px-1.5 py-0.5 rounded-lg backdrop-blur-md pointer-events-none">
          长图
        </span>
      )}
    </div>
  );
}

function LightboxComponent({ index, slides, close }: { index: number; slides: SlideImage[]; close: () => void }) {
  const [plugins, setPlugins] = useState<Plugin[]>([]);
  const isSingle = slides.length === 1;
  useEffect(() => {
    const loaders = [
      import("yet-another-react-lightbox/plugins/download"),
      import("yet-another-react-lightbox/plugins/zoom"),
      import("yet-another-react-lightbox/plugins/fullscreen"),
      import("yet-another-react-lightbox/plugins/captions"),
    ];

    if (!isSingle) {
      loaders.push(import("yet-another-react-lightbox/plugins/counter"));
      loaders.push(import("yet-another-react-lightbox/plugins/thumbnails"));
    }

    Promise.all(loaders).then((modules) => {
      setPlugins(modules.map(m => m.default as Plugin));
    });
  }, [isSingle]);

  if (plugins.length === 0) return null;

  return (
    <Lightbox
      plugins={plugins}
      index={index}
      slides={slides}
      open={true}
      close={close}
      captions={{
        descriptionTextAlign: "center",
        descriptionMaxLines: 3,
      }}
      thumbnails={{
        position: "bottom",
        width: 110,
        height: 74,
        border: 0,
        gap: 24
      }}
      animation={{ fade: 400, swipe: 600, navigation: 400 }}
      render={{
        buttonPrev: isSingle ? () => null : undefined,
        buttonNext: isSingle ? () => null : undefined,
        slideFooter: () => null,
        thumbnail: ({ slide }) => (
          <div className="w-full h-full flex items-center justify-center bg-neutral-200/50 dark:bg-neutral-800/50">
             <img src={slide.src} className="object-cover w-full h-full" alt="" />
          </div>
        ),
      }}
      zoom={{ maxZoomPixelRatio: 3, doubleTapDelay: 300 }}
      controller={{ closeOnBackdropClick: true, closeOnPullDown: true }}
      styles={{
        root: { backgroundColor: "transparent" },
        container: { backgroundColor: "transparent" },
        toolbar: { backgroundColor: "transparent" },
        thumbnailsContainer: { backgroundColor: "transparent" },
        thumbnail: { backgroundColor: "transparent" },
      }}
    />
  );
}

function CodeBlock({ children, language, style, codeStyle }: { children: string; language: string; style: { [key: string]: React.CSSProperties }; codeStyle: React.CSSProperties }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="relative group my-6">
      <SyntaxHighlighter
        PreTag="div"
        className="rounded-2xl !bg-neutral-50 dark:!bg-neutral-900/50 border border-black/5 dark:border-white/5 !p-4"
        language={language}
        style={style}
        wrapLongLines={true}
        codeTagProps={{ style: codeStyle }}
      >
        {children.replace(/\n$/, "")}
      </SyntaxHighlighter>
      <button
        className="absolute top-4 right-4 px-3 py-1.5 bg-white/80 dark:bg-black/50 backdrop-blur-md rounded-xl text-xs font-semibold border border-black/5 dark:border-white/10 opacity-0 group-hover:opacity-100 transition-all hover:scale-105 active:scale-95 shadow-sm"
        onClick={() => {
          navigator.clipboard.writeText(children);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }}
      >
        {copied ? "Copied!" : "Copy"}
      </button>
    </div>
  );
}

export function Markdown({ content, compact }: { content: string; compact?: boolean }) {
  const [index, setIndex] = useState(-1);
  const slides = useRef<SlideImage[]>([]);
  const containerRef = useRef<HTMLDivElement>(null);
  const colorMode = useColorMode();

  const show = useCallback((src: string) => {
    if (!containerRef.current) return;

    const images = Array.from(containerRef.current.querySelectorAll("img.toc-content")) as HTMLImageElement[];
    const newSlides = images.map((img) => {
      const isGenericName = img.alt && (
        /^[a-zA-Z0-9_\-.]+\.[a-zA-Z0-9]+$/.test(img.alt) ||
        img.alt === "image.png" ||
        img.alt === "image"
      );

      return {
        src: img.src,
        title: isGenericName ? undefined : (img.alt || undefined),
        description: undefined,
      };
    });

    slides.current = newSlides;
    const foundIndex = images.findIndex((img) => img.src === src);
    if (foundIndex >= 0) {
      setIndex(foundIndex);
    }
  }, []);

  useEffect(() => {
    slides.current = [];
  }, [content]);

  const Content = useMemo(() => (
    <ReactMarkdown
      className="toc-content min-w-0 dark:text-neutral-300 [overflow-wrap:anywhere]"
      remarkPlugins={[gfm, remarkMath, remarkMermaid, remarkAlert, remarkBreaks]}
      rehypePlugins={[rehypeKatex, rehypeRaw]}
      components={{
        img({ node, src, ...props }) {
          const offset = node!.position!.start.offset!;
          const previousContent = content.slice(0, offset);
          const newlinesBefore = countNewlinesBeforeNode(previousContent, offset);

          const Image = ({ rounded, scale }: { rounded: boolean; scale: string }) => (
            <MarkdownImage
              src={src}
              alt={props.alt}
              show={show}
              rounded={rounded}
              scale={scale}
              compact={compact}
              className={props.className}
            />
          );

          if (shouldRenderMarkdownImageAsBlock(previousContent, newlinesBefore)) {
            return (
              <span className="block w-full text-center my-6">
                <Image scale="0.85" rounded={true} />
              </span>
            );
          } else {
            return (
              <span className="inline-block align-middle mx-1">
                <Image scale="0.5" rounded={false} />
              </span>
            );
          }
        },
        code(props) {
          const { children, className, node, ...rest } = props;
          const match = /language-(\w+)/.exec(className || "");
          const curContent = content.slice(node?.position?.start.offset || 0);
          const isCodeBlock = curContent.trimStart().startsWith("```");

          const codeStyle = {
            fontFamily: 'ui-monospace, "SFMono-Regular", "SF Mono", Consolas, monospace',
            fontSize: isCodeBlock ? "14px" : "13px",
          };

          const language = match ? match[1] : "";

          if (isCodeBlock) {
            return (
              <CodeBlock
                language={language}
                style={colorMode === "dark" ? vscDarkPlus : base16AteliersulphurpoolLight}
                codeStyle={codeStyle}
              >
                {String(children)}
              </CodeBlock>
            );
          }
          return (
            <code
              {...rest}
              className={`bg-neutral-100 dark:bg-neutral-800/80 px-1.5 py-0.5 rounded-md text-[0.9em] text-theme font-medium ${className || ""}`}
              style={codeStyle}
            >
              {children}
            </code>
          );
        },
        blockquote({ children, ...props }) {
          return (
            <blockquote
              className="border-l-4 border-gray-300 dark:border-gray-500 pl-4 italic text-gray-500 dark:text-gray-400"
              {...props}
            >
              {children}
            </blockquote>
          );
        },
        em({ children, ...props }) {
          return (
            <em className="ml-[1px] mr-[4px]" {...props}>
              {children}
            </em>
          );
        },
        strong({ children, ...props }) {
          return (
            <strong className="mx-[1px]" {...props}>
              {children}
            </strong>
          );
        },
        ul({ children, className, ...props }) {
          const listClass = className?.includes("contains-task-list")
            ? "list-none pl-5"
            : "list-disc pl-5 mt-2";
          return (
            <ul className={listClass} {...props}>
              {children}
            </ul>
          );
        },
        ol({ children, ...props }) {
          return (
            <ol className="list-decimal pl-5" {...props}>
              {children}
            </ol>
          );
        },
        li({ children, ...props }) {
          return (
            <li className="pl-2 py-1" {...props}>
              {children}
            </li>
          );
        },
        a({ children, ...props }) {
          return (
            <a
              className="break-words text-[#0686c8] hover:underline dark:text-[#2590f1] [overflow-wrap:anywhere]"
              {...props}
            >
              {children}
            </a>
          );
        },
        h1({ children, ...props }) {
          return (
            <h1
              id={children?.toString()}
              {...props}
              className={`${props.className || ""} mt-4 break-words text-3xl font-bold [overflow-wrap:anywhere]`.trim()}
              style={{ ...props.style, scrollMarginTop: "var(--header-scroll-offset, 7rem)" }}
            >
              {children}
            </h1>
          );
        },
        h2({ children, ...props }) {
          return (
            <h2
              id={children?.toString()}
              {...props}
              className={`${props.className || ""} mt-4 break-words text-2xl font-bold [overflow-wrap:anywhere]`.trim()}
              style={{ ...props.style, scrollMarginTop: "var(--header-scroll-offset, 7rem)" }}
            >
              {children}
            </h2>
          );
        },
        h3({ children, ...props }) {
          return (
            <h3
              id={children?.toString()}
              {...props}
              className={`${props.className || ""} mt-4 break-words text-xl font-bold [overflow-wrap:anywhere]`.trim()}
              style={{ ...props.style, scrollMarginTop: "var(--header-scroll-offset, 7rem)" }}
            >
              {children}
            </h3>
          );
        },
        h4({ children, ...props }) {
          return (
            <h4
              id={children?.toString()}
              {...props}
              className={`${props.className || ""} mt-4 break-words text-lg font-bold [overflow-wrap:anywhere]`.trim()}
              style={{ ...props.style, scrollMarginTop: "var(--header-scroll-offset, 7rem)" }}
            >
              {children}
            </h4>
          );
        },
        h5({ children, ...props }) {
          return (
            <h5
              id={children?.toString()}
              {...props}
              className={`${props.className || ""} mt-4 break-words text-base font-bold [overflow-wrap:anywhere]`.trim()}
              style={{ ...props.style, scrollMarginTop: "var(--header-scroll-offset, 7rem)" }}
            >
              {children}
            </h5>
          );
        },
        h6({ children, ...props }) {
          return (
            <h6
              id={children?.toString()}
              {...props}
              className={`${props.className || ""} mt-4 break-words text-sm font-bold [overflow-wrap:anywhere]`.trim()}
              style={{ ...props.style, scrollMarginTop: "var(--header-scroll-offset, 7rem)" }}
            >
              {children}
            </h6>
          );
        },
        p({ children, node, ...props }) {
          return (
            <p className="mt-2 break-words py-1 [overflow-wrap:anywhere]" {...props}>
              {children}
            </p>
          );
        },
        hr({ children, ...props }) {
          return <hr className="my-4" {...props} />;
        },
        table: ({ node, ...props }) => <table className="table block max-w-full overflow-x-auto" {...props} />,
        th: ({ node, ...props }) => (
          <th className="px-4 py-2 border bg-gray-600" {...props} />
        ),
        td: ({ node, ...props }) => (
          <td className="px-4 py-2 border" {...props} />
        ),
        sup: ({ children, ...props }) => (
          <sup className="text-xs mr-[4px]" {...props}>
            {children}
          </sup>
        ),
        sub: ({ children, ...props }) => (
          <sub className="text-xs mr-[4px]" {...props}>
            {children}
          </sub>
        ),
        section({ children, ...props }) {
          if (props.hasOwnProperty("data-footnotes")) {
            props.className = `${props.className || ""} mt-8`.trim();
          }
          const modifiedChildren = Children.map(children, (child) => {
            if (isValidElement(child) && (child.props as any).node?.tagName === "ol") {
              return cloneElement(child, {
                ...(child.props as any),
                className: "list-decimal px-10 text-sm text-[#6B7280]",
              } as any);
            }
            return child;
          });
          return <section {...props}>{modifiedChildren}</section>;
        },
        iframe({ node, src, title, ...props }) {
          return (
            <div className="my-4 w-full">
              <iframe
                {...props}
                src={src}
                title={title || "Embedded content"}
                className="w-full rounded-xl border border-black/10 dark:border-white/10"
                style={{ minHeight: "400px" }}
                loading="lazy"
                referrerPolicy="no-referrer"
                sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
              />
            </div>
          );
        },
        div({ children, node, ...props }) {
          return <div {...props}>{children}</div>;
        },
      }}
    >
      {content}
    </ReactMarkdown>
  ), [content, show, colorMode, compact]);

  return (
    <div ref={containerRef} className="markdown-container prose prose-zinc dark:prose-invert max-w-none prose-apple min-w-0 [overflow-wrap:anywhere]">
      {Content}
      {index >= 0 && (
        <Suspense fallback={null}>
          <LightboxComponent
            index={index}
            slides={slides.current}
            close={() => setIndex(-1)}
          />
        </Suspense>
      )}
    </div>
  );
}
