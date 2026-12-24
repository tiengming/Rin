import { extractImageWithMetadata } from "./image";
import { stripMarkdown } from "./markdown";

export function stripMarkdownImages(content: string) {
    return content.replace(/!\[.*?\]\((\S+?)(?:\s+"[^"]*")?\)/g, "").trim();
}

export function transformFeedItem(item: any, _admin = false) {
    const { content, hashtags, summary, ...other } = item;
    const avatar = extractImageWithMetadata(content);
    const plainSummary = typeof summary === "string" ? summary : "";
    const plainText = stripMarkdown(content || "");

    let cleanSummary = plainSummary;
    if (!cleanSummary || cleanSummary.length === 0) {
        cleanSummary = plainText.length > 100 ? plainText.slice(0, 100) : plainText;
    }

    return {
        ...other,
        summary: cleanSummary,
        hashtags: hashtags ? hashtags.map(({ hashtag }: any) => hashtag) : [],
        avatar,
    };
}
