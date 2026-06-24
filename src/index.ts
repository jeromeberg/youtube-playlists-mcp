import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { createOAuthClient, authenticate } from "./auth.js";
import {
  listPlaylists,
  getPlaylistVideos,
  addVideoToPlaylist,
  removeVideoFromPlaylist,
  moveVideo,
} from "./youtube.js";

const auth = createOAuthClient();

const server = new McpServer({
  name: "youtube-playlists-mcp",
  version: "1.0.0",
});

server.registerTool(
  "list_playlists",
  { description: "List all YouTube playlists" },
  async () => {
    await authenticate(auth);
    const playlists = await listPlaylists(auth);
    const lines = playlists.map(
      (p) => `ID: ${p.id}\nTitle: ${p.title}\nVideos: ${p.videoCount}\nDescription: ${p.description || "(none)"}`
    );
    return {
      content: [
        {
          type: "text",
          text: lines.length
            ? `Found ${lines.length} playlists:\n\n` + lines.join("\n\n---\n\n")
            : "No playlists found",
        },
      ],
    };
  }
);

server.registerTool(
  "get_playlist_videos",
  {
    description: "Get all videos in a playlist",
    inputSchema: {
      playlist_id: z.string().describe("Playlist ID"),
    },
  },
  async ({ playlist_id }) => {
    await authenticate(auth);
    const videos = await getPlaylistVideos(auth, playlist_id);
    const lines = videos.map(
      (v) =>
        `Position: ${v.position}\nTitle: ${v.title}\nURL: ${v.url}\nVideo ID: ${v.videoId}\nPlaylist Item ID: ${v.playlistItemId}\nDescription: ${v.description || "(none)"}`
    );
    return {
      content: [
        {
          type: "text",
          text: lines.length
            ? `Found ${lines.length} videos:\n\n` + lines.join("\n\n---\n\n")
            : "No videos found in this playlist",
        },
      ],
    };
  }
);

server.registerTool(
  "move_video",
  {
    description: "Move video from one playlist to another",
    inputSchema: {
      playlist_item_id: z.string().describe("playlistItemId of the video"),
      video_id: z.string().describe("videoId of the video to move"),
      target_playlist_id: z.string().describe("Target playlist ID to move the video into"),
    },
  },
  async ({ playlist_item_id, video_id, target_playlist_id }) => {
    await authenticate(auth);
    await moveVideo(auth, playlist_item_id, target_playlist_id, video_id);
    return {
      content: [
        {
          type: "text",
          text: `Video ${video_id} successfully moved to playlist ${target_playlist_id}.`,
        },
      ],
    };
  }
);

server.registerTool(
  "add_video_to_playlist",
  {
    description: "Add video to playlist by video ID",
    inputSchema: {
      playlist_id: z.string().describe("Target playlist ID"),
      video_id: z.string().describe("YouTube video ID to add"),
    },
  },
  async ({ playlist_id, video_id }) => {
    await authenticate(auth);
    const itemId = await addVideoToPlaylist(auth, playlist_id, video_id);
    return {
      content: [
        {
          type: "text",
          text: `Video ${video_id} added to playlist ${playlist_id}. Playlist item ID: ${itemId}`,
        },
      ],
    };
  }
);

server.registerTool(
  "remove_video_from_playlist",
  {
    description: "Remove a video from a playlist using its playlist item ID",
    inputSchema: {
      playlist_item_id: z.string().describe("playlistItemId to remove (from get_playlist_videos)"),
    },
  },
  async ({ playlist_item_id }) => {
    await authenticate(auth);
    await removeVideoFromPlaylist(auth, playlist_item_id);
    return {
      content: [
        {
          type: "text",
          text: `Video ${playlist_item_id} removed successfully from playlist`,
        },
      ],
    };
  }
);

async function main() {
  try {
    await authenticate(auth);
    process.stderr.write("YouTube authentication successful\n");
  } catch (err) {
    process.stderr.write(`Authentication error: ${err}\n`);
    process.stderr.write("Authentication will be retried on first tool call\n");
  }

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  process.stderr.write(`Fatal error: ${err}\n`);
  process.exit(1);
});
