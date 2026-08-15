import { HttpModule, HttpService } from "@nestjs/axios";
import { Global, Injectable, Module } from "@nestjs/common";
import { firstValueFrom } from "rxjs";

@Injectable()
export class ExternalHttpClient {
  constructor(private readonly http: HttpService) {}

  async getJson<T>(url: string, headers?: Record<string, string>): Promise<T> {
    const response = await firstValueFrom(this.http.get<T>(url, { headers }));
    return response.data;
  }
}

@Global()
@Module({
  imports: [HttpModule.register({ timeout: 5_000, maxRedirects: 0 })],
  providers: [ExternalHttpClient],
  exports: [ExternalHttpClient],
})
export class ExternalHttpClientModule {}
