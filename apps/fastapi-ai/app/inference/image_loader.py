import asyncio
import io
import ipaddress
import socket
import warnings
from urllib.parse import urlsplit

import httpx
from PIL import Image, ImageOps


class InvalidImage(ValueError):
    pass


class ImageLoader:
    def __init__(self, settings, transport=None):
        self.settings = settings
        self.transport = transport

    async def download(self, url):
        # Exact trusted hosts only; no arbitrary URLs, credentials, redirects or private networks.
        parsed = urlsplit(url)
        hosts = {host.strip().lower() for host in self.settings.ALLOWED_IMAGE_HOSTS.split(",") if host.strip()}
        if (parsed.scheme != "https" or not parsed.hostname or parsed.hostname.lower() not in hosts
                or parsed.username or parsed.password or parsed.port not in (None, 443) or parsed.fragment):
            raise InvalidImage("Image URL is not allowed")
        addresses = await asyncio.to_thread(socket.getaddrinfo, parsed.hostname, 443, 0, socket.SOCK_STREAM)
        ips = {entry[4][0] for entry in addresses}
        if not ips or any(not ipaddress.ip_address(ip).is_global for ip in ips):
            raise InvalidImage("Non-public image host")
        # Pin the validated IP for the connection to prevent DNS rebinding; keep TLS SNI/Host.
        # EC2/container networks may have no IPv6 route even when the CDN publishes AAAA records.
        # Prefer a validated IPv4 address, while retaining support for IPv6-only trusted hosts.
        ip = min(ips, key=lambda value: (ipaddress.ip_address(value).version, value))
        pinned = httpx.URL(url).copy_with(host=ip)
        max_bytes = self.settings.MAX_IMAGE_SIZE_MB * 1024 * 1024
        async with httpx.AsyncClient(timeout=self.settings.IMAGE_DOWNLOAD_TIMEOUT_SECONDS,
                                     follow_redirects=False, trust_env=False,
                                     transport=self.transport) as client:
            async with client.stream("GET", pinned, headers={"Host": parsed.hostname},
                                     extensions={"sni_hostname": parsed.hostname}) as response:
                if response.status_code != 200:
                    raise InvalidImage("Image download failed")
                mime = response.headers.get("content-type", "").split(";")[0].lower()
                # Some trusted CDN objects omit Content-Type; decode() still verifies
                # the actual image format, dimensions, and frame count below.
                if mime and mime not in ("image/jpeg", "image/png", "image/webp"):
                    raise InvalidImage("Unsupported image content type")
                if int(response.headers.get("content-length", "0")) > max_bytes:
                    raise InvalidImage("Image too large")
                data = bytearray()
                async for chunk in response.aiter_bytes():
                    data.extend(chunk)
                    if len(data) > max_bytes:
                        raise InvalidImage("Image too large")
        return await asyncio.to_thread(self.decode, bytes(data))

    def decode(self, data):
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(data)) as image:
                if image.format not in ("JPEG", "PNG", "WEBP"):
                    raise InvalidImage("Unsupported image format")
                if image.width * image.height > self.settings.MAX_IMAGE_PIXELS or getattr(image, "n_frames", 1) != 1:
                    raise InvalidImage("Image dimensions/animation are not allowed")
                image.load()
                return ImageOps.exif_transpose(image).convert("RGB")
