// supabase/functions/fetch-instagram-followers/index.ts
// PRODUCTION VERSION - With improved rate limiting and manual fallback

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface InstagramData {
  followers_count: number;
  username: string;
  full_name?: string;
  profile_pic_url?: string;
}

function isFollowerCount(count: unknown): count is number {
  return typeof count === 'number' && Number.isInteger(count) && count >= 0 && count <= 2_147_483_647;
}

async function fetchBusinessDiscovery(username: string, signal: AbortSignal): Promise<InstagramData | null> {
  const accountId = Deno.env.get('META_INSTAGRAM_ACCOUNT_ID');
  const token = Deno.env.get('META_INSTAGRAM_ACCESS_TOKEN');
  const version = Deno.env.get('META_GRAPH_API_VERSION');
  if (!accountId || !token || !version || !/^\d+$/.test(accountId) || !/^v\d+\.\d+$/.test(version)) {
    return null;
  }

  const url = new URL('https://graph.facebook.com/' + version + '/' + accountId);
  url.searchParams.set('fields', 'business_discovery.username(' + username + '){username,followers_count}');
  try {
    const response = await fetch(url, { signal, headers: { Authorization: 'Bearer ' + token } });
    if (!response.ok) {
      console.warn('Instagram Business Discovery returned status', response.status);
      return null;
    }
    const { business_discovery: profile } = await response.json();
    if (profile?.username?.toLowerCase() !== username || !isFollowerCount(profile.followers_count)) return null;
    return { username, followers_count: profile.followers_count };
  } catch {
    console.warn('Instagram Business Discovery request failed');
    return null;
  }
}

async function scrapeInstagramProfile(username: string, signal: AbortSignal): Promise<InstagramData | null> {
  try {
    const url = `https://www.instagram.com/api/v1/users/web_profile_info/?username=${username}`;
    
    const response = await fetch(url, {
      signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'X-IG-App-ID': '936619743392459',
        'Accept': '*/*',
        'Accept-Language': 'en-US,en;q=0.9',
        'Referer': 'https://www.instagram.com/',
        'Sec-Fetch-Dest': 'empty',
        'Sec-Fetch-Mode': 'cors',
        'Sec-Fetch-Site': 'same-origin',
      },
    });

    if (!response.ok) {
      throw new Error(`Instagram API returned ${response.status}`);
    }

    const data = await response.json();
    
    if (isFollowerCount(data?.data?.user?.edge_followed_by?.count)) {
      const user = data.data.user;
      return {
        followers_count: user.edge_followed_by.count,
        username: user.username,
        full_name: user.full_name,
        profile_pic_url: user.profile_pic_url_hd || user.profile_pic_url,
      };
    }

    throw new Error('Invalid response format');
  } catch (error) {
    console.error('Scraping error:', error);
    return signal.aborted ? null : await scrapeFromHTML(username, signal);
  }
}

async function scrapeFromHTML(username: string, signal: AbortSignal): Promise<InstagramData | null> {
  try {
    const htmlUrl = `https://www.instagram.com/${username}/`;
    const htmlResponse = await fetch(htmlUrl, {
      signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
    });

    if (!htmlResponse.ok) return null;
    const html = await htmlResponse.text();
    
    const jsonMatch = html.match(/<script type="application\/ld\+json">({.*?})<\/script>/);
    if (jsonMatch) {
      const jsonData = JSON.parse(jsonMatch[1]);
      const followers = jsonData?.mainEntityofPage?.interactionStatistic?.userInteractionCount;
      
      if ((typeof followers === "number" || (typeof followers === "string" && /^\d+$/.test(followers))) && isFollowerCount(Number(followers))) {
        return {
          followers_count: Number(followers),
          username: username,
        };
      }
    }

    const sharedDataMatch = html.match(/window\._sharedData = ({.*?});<\/script>/);
    if (sharedDataMatch) {
      const sharedData = JSON.parse(sharedDataMatch[1]);
      const user = sharedData?.entry_data?.ProfilePage?.[0]?.graphql?.user;
      
      if (isFollowerCount(user?.edge_followed_by?.count)) {
        return {
          followers_count: user.edge_followed_by.count,
          username: user.username,
          full_name: user.full_name,
          profile_pic_url: user.profile_pic_url_hd,
        };
      }
    }
  } catch (fallbackError) {
    console.error('Fallback scraping failed:', fallbackError);
  }

  return null;
}

/**
 * IMPROVED RATE LIMITING
 * - Per-user: 1 request per 2 minutes
 * - Global: Max 10 requests per minute (to avoid Instagram rate limits)
 */
async function checkRateLimit(supabase: SupabaseClient, userId: string): Promise<{ allowed: boolean; reason?: string }> {
  // Check per-user rate limit (2 minutes)
  const twoMinutesAgo = new Date(Date.now() - 2 * 60 * 1000).toISOString();
  
  const { data: userRecent, error: userError } = await supabase
    .from('instagram_scrape_queue')
    .select('created_at')
    .eq('user_id', userId)
    .gte('created_at', twoMinutesAgo)
    .limit(1);

  if (userError) {
    console.error('User rate limit check error:', userError);
    throw userError;
  }

  if (userRecent && userRecent.length > 0) {
    return { 
      allowed: false, 
      reason: 'Please wait 2 minutes before trying again' 
    };
  }

  // Check global rate limit (10 per minute)
  const oneMinuteAgo = new Date(Date.now() - 60 * 1000).toISOString();
  
  const { data: globalRecent, error: globalError } = await supabase
    .from('instagram_scrape_queue')
    .select('id')
    .gte('created_at', oneMinuteAgo);

  if (globalError) {
    throw globalError;
  }

  if (globalRecent && globalRecent.length >= 10) {
    return { 
      allowed: false, 
      reason: 'System is busy. Please try again in 1 minute' 
    };
  }

  return { allowed: true };
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      {
        global: {
          headers: { Authorization: req.headers.get('Authorization')! },
        },
      }
    );

    const {
      data: { user },
      error: userError,
    } = await supabaseClient.auth.getUser();

    if (userError || !user) {
      console.error('Auth error:', userError);
      return new Response(
        JSON.stringify({
          error: 'Authentication required',
          can_proceed_manually: true, // Allow manual entry
        }),
        {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    const payload = await req.json().catch(() => null);
    const cleanHandle = typeof payload?.instagram_handle === 'string'
      ? payload.instagram_handle.trim().replace(/^@/, '').toLowerCase() : '';

    if (!/^[a-z0-9._]{1,30}$/.test(cleanHandle)) {
      return new Response(
        JSON.stringify({ 
          error: 'Enter a valid Instagram username',
          can_proceed_manually: true,
        }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    // Only use the queue client after verifying the caller's identity.
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!serviceKey) throw new Error('Instagram queue credentials are unavailable');
    const queueClient = createClient(Deno.env.get('SUPABASE_URL') ?? '', serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const rateLimitCheck = await checkRateLimit(queueClient, user.id);

    if (!rateLimitCheck.allowed) {
      return new Response(
        JSON.stringify({
          error: rateLimitCheck.reason || 'Rate limit exceeded',
          can_proceed_manually: true, // Allow manual entry
          retry_after: 120, // seconds
        }),
        {
          status: 429,
          headers: { 
            ...corsHeaders, 
            'Content-Type': 'application/json',
            'Retry-After': '120',
          },
        }
      );
    }

    // Add to queue
    const { data: queueEntry, error: queueError } = await queueClient
      .from('instagram_scrape_queue')
      .insert({
        user_id: user.id,
        instagram_handle: cleanHandle,
        status: 'processing',
      })
      .select()
      .single();

    if (queueError) {
      console.error('Queue error:', queueError);
      return new Response(
        JSON.stringify({ 
          error: 'Failed to queue request',
          can_proceed_manually: true,
        }),
        {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    const instagramData = await fetchBusinessDiscovery(cleanHandle, AbortSignal.timeout(5_000))
      ?? await scrapeInstagramProfile(cleanHandle, AbortSignal.timeout(10_000));

    if (!instagramData) {
      // Update queue as failed but don't block user signup
      await queueClient
        .from('instagram_scrape_queue')
        .update({
          status: 'failed',
          error_message: 'Could not fetch Instagram data - user can enter manually',
        })
        .eq('id', queueEntry.id);

      return new Response(
        JSON.stringify({
          error: 'Instagram didn’t return a follower count. Enter the count shown on your profile.',
          can_proceed_manually: true,
          instagram_handle: cleanHandle,
        }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    // Update queue as completed
    await queueClient
      .from('instagram_scrape_queue')
      .update({
        status: 'completed',
        followers_count: instagramData.followers_count,
      })
      .eq('id', queueEntry.id);

    console.log('✓ Successfully fetched:', instagramData.followers_count, 'followers');

    return new Response(
      JSON.stringify({
        followers_count: instagramData.followers_count,
        username: instagramData.username,
        fetched_at: queueEntry.created_at,
        full_name: instagramData.full_name,
        profile_pic_url: instagramData.profile_pic_url,
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );

  } catch (error) {
    console.error('Error:', error);
    return new Response(
      JSON.stringify({
        error: 'Instagram lookup is temporarily unavailable.',
        can_proceed_manually: true, // Always allow manual entry on error
      }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }
});