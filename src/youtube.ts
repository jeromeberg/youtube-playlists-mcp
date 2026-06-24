import { google, youtube_v3 } from "googleapis";
import type { OAuth2Client } from "./auth.js";

export type Playlist = {
  id: string;
  title: string;
  description: string;
  videoCount: number;
};

export type PlaylistVideo = {
  playlistItemId: string;
  videoId: string;
  title: string;
  url: string;
  description: string;
  position: number;
  thumbnailUrl: string | null;
};

function yt(auth: OAuth2Client) {
  return google.youtube({ version: "v3", auth });
}

export async function listPlaylists(auth: OAuth2Client): Promise<Playlist[]> {
  const youtube = yt(auth);
  const playlists: Playlist[] = [];
  let pageToken: string | undefined;

  do {
    const res = await youtube.playlists.list({
      part: ["snippet", "contentDetails"],
      mine: true,
      maxResults: 50,
      pageToken,
    });

    for (const item of res.data.items ?? []) {
      playlists.push({
        id: item.id!,
        title: item.snippet?.title ?? "(untitled)",
        description: item.snippet?.description ?? "",
        videoCount: item.contentDetails?.itemCount ?? 0,
      });
    }

    pageToken = res.data.nextPageToken ?? undefined;
  } while (pageToken);

  return playlists;
}

export async function getPlaylistVideos(
  auth: OAuth2Client,
  playlistId: string
): Promise<PlaylistVideo[]> {
  const youtube = yt(auth);
  const items: PlaylistVideo[] = [];
  let pageToken: string | undefined;

  do {
    const res = await youtube.playlistItems.list({
      part: ["snippet", "contentDetails"],
      playlistId,
      maxResults: 50,
      pageToken,
    });

    for (const item of res.data.items ?? []) {
      const videoId = item.snippet?.resourceId?.videoId ?? item.contentDetails?.videoId ?? "";
      items.push({
        playlistItemId: item.id!,
        videoId,
        title: item.snippet?.title ?? "(untitled)",
        url: `https://www.youtube.com/watch?v=${videoId}`,
        description: item.snippet?.description ?? "",
        position: item.snippet?.position ?? 0,
        thumbnailUrl: item.snippet?.thumbnails?.default?.url ?? null,
      });
    }

    pageToken = res.data.nextPageToken ?? undefined;
  } while (pageToken);

  return items;
}

export async function addVideoToPlaylist(
  auth: OAuth2Client,
  playlistId: string,
  videoId: string,
  position?: number
): Promise<string> {
  const youtube = yt(auth);
  const body: youtube_v3.Schema$PlaylistItem = {
    snippet: {
      playlistId,
      resourceId: {
        kind: "youtube#video",
        videoId,
      },
    },
  };
  if (position !== undefined) {
    body.snippet!.position = position;
  }

  const res = await youtube.playlistItems.insert({
    part: ["snippet"],
    requestBody: body,
  });

  return res.data.id!;
}

export async function removeVideoFromPlaylist(
  auth: OAuth2Client,
  playlistItemId: string
): Promise<void> {
  const youtube = yt(auth);
  await youtube.playlistItems.delete({ id: playlistItemId });
}

export async function moveVideo(
  auth: OAuth2Client,
  playlistItemId: string,
  targetPlaylistId: string,
  videoId: string
): Promise<void> {
  await addVideoToPlaylist(auth, targetPlaylistId, videoId);
  await removeVideoFromPlaylist(auth, playlistItemId);
}

