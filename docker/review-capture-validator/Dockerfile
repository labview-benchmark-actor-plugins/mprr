FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build

WORKDIR /workspace

COPY tools/review-capture-validator/ReviewCaptureValidator.csproj tools/review-capture-validator/
RUN dotnet restore tools/review-capture-validator/ReviewCaptureValidator.csproj

COPY tools/review-capture-validator/ tools/review-capture-validator/
RUN dotnet publish tools/review-capture-validator/ReviewCaptureValidator.csproj -c Release -o /app /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/runtime:8.0

RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg tesseract-ocr \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /input
COPY --from=build /app /app

ENTRYPOINT ["dotnet", "/app/ReviewCaptureValidator.dll"]
